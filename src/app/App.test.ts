// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { useAuthStore } from '@/shared/auth/store'
import { requestConnectionCheck, serverUnavailable } from '@/shared/api/connection'
import App from './App.vue'
import router from './router'

const { get, post, patch } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))
vi.mock('@/shared/api', () => ({ apiClient: { GET: get, POST: post, PATCH: patch } }))

const success = (data: unknown) => ({ data, response: new Response() })
const pendingResponse = () => {
  let finish!: (result: ReturnType<typeof success>) => void
  const response = new Promise<ReturnType<typeof success>>(resolve => { finish = resolve })
  return { response, finish }
}

it('shows Offline in the navbar only when the API health check fails', async () => {
  let health = 200
  get.mockReset().mockImplementation(async (path: string) => {
    if (path === '/ping') return { response: new Response(null, { status: health }) }
    return { error: { error: 'Ошибка отдельного запроса' }, response: new Response(null, { status: 503 }) }
  })
  const pinia = createPinia()
  useAuthStore(pinia).setTokens('access', 'refresh', {
    user_id: 'teacher', email: '', first_name: '', last_name: '', is_superuser: false,
  })
  await router.push('/courses')
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mount(App, { global: { plugins: [pinia, [VueQueryPlugin, { queryClient }], router] } })
  const badge = () => wrapper.find('.n-layout-header [role="status"]')
  try {
    await vi.waitFor(() => expect(get).toHaveBeenCalledWith('/ping', expect.anything()))
    expect(badge().exists()).toBe(false)

    health = 503
    requestConnectionCheck()
    await vi.waitFor(() => expect(badge().text()).toBe('Offline'))

    health = 200
    requestConnectionCheck()
    await vi.waitFor(() => expect(badge().exists()).toBe(false))
    await vi.waitFor(() => expect(get.mock.calls.filter(([path]) => path === '/courses/courses')).toHaveLength(2))
    expect(badge().exists()).toBe(false)
  } finally {
    wrapper.unmount()
    queryClient.clear()
    serverUnavailable.value = false
    get.mockReset()
  }
})

it('deduplicates login and creation, refreshes the course list and logs out with an expired access token', async () => {
  const firstList = pendingResponse()
  const login = pendingResponse()
  const create = pendingResponse()
  const logout = pendingResponse()
  const user = { user_id: 'teacher', first_name: 'Иван', last_name: 'Иванов', email: 'teacher@example.test' }
  const course = { course_id: 'new-course', teacher_id: user.user_id, title: 'Новый курс', visibility: true }
  let reads = 0
  get.mockImplementation(async (path: string) => {
    if (path === '/courses/courses') return ++reads === 1 ? firstList.response : success({ courses: [course] })
    if (path === '/courses/course') return success({ course })
    if (path === '/lessons/lessons') return success({ lessons: [] })
    throw new Error(`Unexpected GET ${path}`)
  })
  post.mockImplementation((path: string) => {
    if (path === '/auth/login') return login.response
    if (path === '/courses/create') return create.response
    if (path === '/auth/logout') return logout.response
    throw new Error(`Unexpected POST ${path}`)
  })

  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  await router.push('/auth/login')
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  const wrapper = mount(App, {
    attachTo: document.body,
    global: { plugins: [pinia, [VueQueryPlugin, { queryClient }], router] },
  })
  const button = (label: string) => {
    const element = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === label)
    expect(element).toBeDefined()
    return element!
  }

  try {
    await wrapper.get('input').setValue(user.email)
    await wrapper.get('input[type="password"]').setValue('password')
    await Promise.all([wrapper.get('form').trigger('submit'), wrapper.get('form').trigger('submit')])
    await vi.waitFor(() => expect(post.mock.calls.filter(([path]) => path === '/auth/login')).toHaveLength(1))
    login.finish(success({ user, access_token: 'access', refresh_token: 'refresh' }))
    await vi.waitFor(() => {
      expect(router.currentRoute.value.name).toBe('courses')
      expect(reads).toBe(1)
    })

    button('Создать курс').click()
    await vi.waitFor(() => expect(document.querySelector('.n-modal form')).not.toBeNull())
    const form = document.querySelector<HTMLFormElement>('.n-modal form')!
    const title = form.querySelector('input')!
    title.value = course.title
    title.dispatchEvent(new Event('input', { bubbles: true }))
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() => expect(post.mock.calls.filter(([path]) => path === '/courses/create')).toHaveLength(1))
    create.finish(success({ course }))
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('course'))

    expect(reads).toBe(2)
    expect(get.mock.calls[0][1].signal.aborted).toBe(true)
    firstList.finish(success({ courses: [] }))
    await router.push('/courses')
    await vi.waitFor(() => expect(wrapper.text()).toContain(course.title))

    await router.push('/profile')
    button('Выйти').click()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('login'))
    expect(auth.isAuthenticated).toBe(false)
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0)
    expect(post).toHaveBeenCalledWith('/auth/logout', {
      headers: { Authorization: 'Bearer access' },
      body: { refresh_token: 'refresh' },
    })
    post.mockResolvedValueOnce(success({ access_token: 'fresh-access' }))
      .mockResolvedValueOnce(success({}))
    logout.finish({ data: {}, response: new Response(null, { status: 401 }) })
    await vi.waitFor(() => expect(post).toHaveBeenLastCalledWith('/auth/logout', {
      headers: { Authorization: 'Bearer fresh-access' },
      body: { refresh_token: 'refresh' },
    }))
    expect(post).toHaveBeenCalledWith('/auth/refresh', { body: { refresh_token: 'refresh' } })
    expect(auth.isAuthenticated).toBe(false)
  } finally {
    wrapper.unmount()
    queryClient.clear()
  }
})

it('validates changed profile names and sends only the trimmed changes', async () => {
  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  const user = { user_id: 'teacher', email: 'teacher@example.test', first_name: 'Иван', last_name: '', is_superuser: false }
  auth.setTokens('access', 'refresh', user)
  patch.mockReset().mockResolvedValue(success({ ...user, first_name: 'Павел' }))
  await router.push('/profile')
  const queryClient = new QueryClient()
  const wrapper = mount(App, { global: { plugins: [pinia, [VueQueryPlugin, { queryClient }], router] } })
  try {
    await wrapper.findAll('button').find(button => button.text() === 'Редактировать')!.trigger('click')
    const form = wrapper.get('form')
    expect(form.get<HTMLButtonElement>('button[type=submit]').element.disabled).toBe(true)
    const name = form.get<HTMLInputElement>('input[aria-label="Имя"]')
    await name.setValue('я'.repeat(101))
    await form.trigger('submit')
    await vi.waitFor(() => expect(form.text()).toContain('Введите имя длиной от 1 до 100 символов'))
    expect(patch).not.toHaveBeenCalled()

    await vi.waitFor(() => expect(name.element.disabled).toBe(false))
    await name.setValue('  Павел  ')
    await form.trigger('submit')
    await vi.waitFor(() => expect(patch).toHaveBeenCalledExactlyOnceWith('/auth/me', { body: { first_name: 'Павел' } }))
    await vi.waitFor(() => expect(auth.user?.first_name).toBe('Павел'))
  } finally {
    wrapper.unmount()
    queryClient.clear()
    patch.mockReset()
  }
})
