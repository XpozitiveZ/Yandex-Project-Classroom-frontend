import { createPinia, setActivePinia } from 'pinia'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useAuthStore } from '@/shared/auth/store'

const fetchMock = vi.fn(async (_request: Request): Promise<Response> => new Response('{}', { status: 401 }))
vi.stubEnv('VITE_API_BASE_URL', 'https://classroom.test/api')
vi.stubGlobal('fetch', fetchMock)
vi.stubGlobal('localStorage', { setItem: vi.fn(), removeItem: vi.fn() })
const { apiClient } = await import('./client')
const { setupApiInterceptors } = await import('./interceptors')

const page = { render: () => null }
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/courses', component: page },
    { path: '/auth/login', name: 'login', component: page, meta: { requiresGuest: true } },
  ],
})
const user = { user_id: 'user', email: '', first_name: '', last_name: '', is_superuser: false }
let eject: () => void

beforeEach(async () => {
  setActivePinia(createPinia())
  useAuthStore().setTokens('access', 'refresh', user)
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => new Response('{}', { status: 401 }))
  await router.push('/courses')
  eject = setupApiInterceptors(router)
})

afterEach(() => eject())
afterAll(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('adds the token to protected requests and redirects only on a session 401', async () => {
  const auth = useAuthStore()
  const sessionId = auth.sessionId
  await apiClient.POST('/auth/login', { body: { email: 'test@example.test', password: 'test' } })
  expect(fetchMock.mock.calls[0][0].headers.get('Authorization')).toBeNull()
  expect(auth.isAuthenticated).toBe(true)

  fetchMock.mockImplementationOnce(async () => new Response('{}', { status: 401 }))
    .mockImplementationOnce(async () => Response.json({ access_token: 'renewed' }))
    .mockImplementationOnce(async () => new Response('{"courses":[]}'))
  const courses = await apiClient.GET('/courses/courses')
  expect(courses.data?.courses).toEqual([])
  expect(fetchMock.mock.calls[1][0].headers.get('Authorization')).toBe('Bearer access')
  expect(new URL(fetchMock.mock.calls[2][0].url).pathname).toBe('/api/auth/refresh')
  expect(fetchMock.mock.calls[3][0].headers.get('Authorization')).toBe('Bearer renewed')
  expect(auth.accessToken).toBe('renewed')
  expect(auth.sessionId).toBe(sessionId)

  await apiClient.GET('/courses/courses')
  expect(auth.isAuthenticated).toBe(false)
  await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('login'))
  expect(router.currentRoute.value.query.redirect).toBe('/courses')
})

it('shares a refresh across simultaneous reads and writes and replays the write body', async () => {
  let finishRefresh!: (response: Response) => void
  const refreshResponse = new Promise<Response>(resolve => { finishRefresh = resolve })
  const created = { title: 'Новый курс', description: 'Описание' }
  const refresh = vi.fn(() => refreshResponse)
  fetchMock.mockImplementation(async (request) => {
    if (new URL(request.url).pathname.endsWith('/auth/refresh')) return refresh()
    if (request.headers.get('Authorization') === 'Bearer access') {
      if (request.method === 'POST') expect(await request.json()).toEqual(created)
      return new Response('{}', { status: 401 })
    }
    if (request.method === 'POST') {
      expect(await request.json()).toEqual(created)
      return Response.json({ course: { course_id: 'new-course' } }, { status: 201 })
    }
    return Response.json({ courses: [] })
  })

  const pending = Promise.all([
    apiClient.GET('/courses/courses'),
    apiClient.POST('/courses/create', { body: created }),
  ])
  await vi.waitFor(() => {
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
  finishRefresh(Response.json({ access_token: 'renewed' }))
  const [list, write] = await pending
  expect(list.data?.courses).toEqual([])
  expect(write.data?.course?.course_id).toBe('new-course')
  expect(refresh).toHaveBeenCalledTimes(1)
})

it('keeps the existing refresh token when the gateway renews only the access token', async () => {
  const auth = useAuthStore()
  const sessionId = auth.sessionId
  fetchMock
    .mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ access_token: 'renewed' }))
    .mockResolvedValueOnce(Response.json({ courses: [] }))
    .mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ access_token: 'renewed-again' }))
    .mockResolvedValueOnce(Response.json({ courses: [] }))

  await expect(apiClient.GET('/courses/courses')).resolves.toMatchObject({ data: { courses: [] } })
  await expect(apiClient.GET('/courses/courses')).resolves.toMatchObject({ data: { courses: [] } })
  expect(auth.sessionId).toBe(sessionId)
  expect(auth.accessToken).toBe('renewed-again')
  expect(auth.refreshToken).toBe('refresh')
  expect(await fetchMock.mock.calls[4][0].json()).toEqual({ refresh_token: 'refresh' })
  expect(fetchMock.mock.calls[5][0].headers.get('Authorization')).toBe('Bearer renewed-again')
  expect(localStorage.setItem).toHaveBeenLastCalledWith('classroom_auth', JSON.stringify({
    accessToken: 'renewed-again', refreshToken: 'refresh', user,
  }))
})

it('discards delayed responses after signing in again with the same account', async () => {
  let finishRefresh!: (response: Response) => void
  let finishRead!: (response: Response) => void
  const refreshResponse = new Promise<Response>(resolve => { finishRefresh = resolve })
  const readResponse = new Promise<Response>(resolve => { finishRead = resolve })
  fetchMock
    .mockImplementationOnce(() => readResponse)
    .mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockImplementationOnce(() => refreshResponse)

  const pending = Promise.allSettled([apiClient.GET('/courses/courses'), apiClient.GET('/auth/me')])
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))

  const auth = useAuthStore()
  auth.clearTokens()
  auth.setTokens('access', 'refresh', user)
  finishRead(Response.json({ courses: [{ course_id: 'old-course' }] }))
  finishRefresh(Response.json({ access_token: 'expired-session-token' }))

  const results = await pending
  for (const result of results) {
    expect(result).toMatchObject({ status: 'rejected', reason: { name: 'AbortError' } })
  }
  expect(auth.accessToken).toBe('access')
  expect(auth.refreshToken).toBe('refresh')
  expect(router.currentRoute.value.path).toBe('/courses')
})
