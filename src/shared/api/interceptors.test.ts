import { createPinia, setActivePinia } from 'pinia'
import { afterAll, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useAuthStore } from '@/shared/auth/store'

const fetchMock = vi.fn<[Request], Promise<Response>>()
vi.stubEnv('VITE_API_BASE_URL', 'https://classroom.test/api')
vi.stubGlobal('fetch', fetchMock)
vi.stubGlobal('localStorage', { setItem: vi.fn(), removeItem: vi.fn() })
const { apiClient } = await import('./client')
const { setupApiInterceptors } = await import('./interceptors')

afterAll(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('adds the token to protected requests and redirects only on a session 401', async () => {
  setActivePinia(createPinia())
  const auth = useAuthStore()
  const page = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/courses', component: page },
      { path: '/auth/login', name: 'login', component: page, meta: { requiresGuest: true } },
    ],
  })
  await router.push('/courses')
  setupApiInterceptors(router)
  auth.setTokens('access', 'refresh', {
    user_id: 'user', email: '', first_name: '', last_name: '', is_superuser: false,
  })

  fetchMock.mockImplementation(async () => new Response('{}', { status: 401 }))
  await apiClient.POST('/auth/login', { body: { email: 'test@example.test', password: 'test' } })
  expect(fetchMock.mock.calls[0][0].headers.get('Authorization')).toBeNull()
  expect(auth.isAuthenticated).toBe(true)

  fetchMock.mockImplementationOnce(async () => new Response('{}', { status: 401 }))
    .mockImplementationOnce(async () => new Response('{"access_token":"renewed"}'))
    .mockImplementationOnce(async () => new Response('{"courses":[]}'))
  const courses = await apiClient.GET('/courses/courses')
  expect(courses.data?.courses).toEqual([])
  expect(fetchMock.mock.calls[1][0].headers.get('Authorization')).toBe('Bearer access')
  expect(new URL(fetchMock.mock.calls[2][0].url).pathname).toBe('/api/auth/refresh')
  expect(fetchMock.mock.calls[3][0].headers.get('Authorization')).toBe('Bearer renewed')
  expect(auth.accessToken).toBe('renewed')

  await apiClient.GET('/courses/courses')
  expect(auth.isAuthenticated).toBe(false)
  await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('login'))
  expect(router.currentRoute.value.query.redirect).toBe('/courses')
})
