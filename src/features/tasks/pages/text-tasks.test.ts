// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '@/app/App.vue'
import router from '@/app/router'
import { serverUnavailable } from '@/shared/api/connection'
import { useAuthStore } from '@/shared/auth/store'
import { forgetCourse, saveCourseOffline } from '@/shared/offline/courses'
import type { TaskStatus } from '../queries'

const { get, post, patch } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))
vi.mock('@/shared/api', () => ({ apiClient: { GET: get, POST: post, PATCH: patch } }))

const course = { course_id: 'course', teacher_id: 'teacher' }
const lesson = { lesson_id: 'lesson', course_id: course.course_id, title: 'Урок' }
const task = { ...lesson, task_id: 'task', task_type: 'text', title: 'Пересказ', description: 'Условие задания' } as const
const success = (data: unknown) => ({ data, response: new Response() })
let queryClient: QueryClient
let wrapper: VueWrapper

beforeEach(() => {
  vi.resetAllMocks()
  get.mockImplementation(async (path: string) => {
    switch (path) {
      case '/courses/course': return success({ course })
      case '/lessons/lesson': return success({ lesson })
      case '/lessons/lessons': return success({ lessons: [lesson] })
      case '/tasks/task': return success({ task })
      default: throw new Error(`Unexpected GET ${path}`)
    }
  })
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})

afterEach(async () => {
  wrapper?.unmount()
  queryClient.clear()
  serverUnavailable.value = false
  await forgetCourse('student', course.course_id)
  await forgetCourse('teacher', course.course_id)
})

async function openPage(user_id: string, path: string, cached = false) {
  const pinia = createPinia()
  useAuthStore(pinia).setTokens('access', 'refresh', {
    user_id, email: '', first_name: '', last_name: '', is_superuser: false,
  })
  if (cached) {
    await saveCourseOffline(course.course_id)
    get.mockResolvedValue({ error: { error: 'Unavailable' }, response: new Response(null, { status: 503 }) })
  }
  await router.push(path)
  wrapper = mount(App, {
    attachTo: document.body,
    global: { plugins: [pinia, [VueQueryPlugin, { queryClient }], router] },
  })
}

const button = (label: string) => [...document.querySelectorAll('button')].find(el => el.textContent?.trim() === label)

it('creates a checkbox task from the lesson with the task types supported by the current API', async () => {
  get.mockImplementation(async (path: string) => {
    if (path === '/courses/course') return success({ course })
    if (path === '/lessons/lesson') return success({ lesson })
    if (path === '/tasks/teacher-tasks') return success({ tasks: post.mock.calls.length ? [{ ...task, task_type: 'checkbox' }] : [] })
    throw new Error(`Unexpected GET ${path}`)
  })
  post.mockResolvedValue(success({ task_id: task.task_id }))
  await openPage('teacher', '/lessons/lesson')
  await vi.waitFor(() => expect(button('Добавить задание')).toBeDefined())
  button('Добавить задание')!.click()
  await vi.waitFor(() => expect(document.querySelector('.n-modal input[value="checkbox"]')).toBeTruthy())
  expect([...document.querySelectorAll<HTMLInputElement>('.n-modal input[type=radio]')].map(input => input.value)).toEqual(['checkbox', 'lab'])
  const modal = document.querySelector('.n-modal')!
  const title = modal.querySelector<HTMLInputElement>('input[placeholder="Название"]')!
  const description = modal.querySelector<HTMLTextAreaElement>('textarea')!
  title.value = task.title
  title.dispatchEvent(new Event('input', { bubbles: true }))
  expect(button('Создать')?.disabled).toBe(true)
  description.value = task.description
  description.dispatchEvent(new Event('input', { bubbles: true }))
  await vi.waitFor(() => expect(button('Создать')?.disabled).toBe(false))
  button('Создать')!.click()

  await vi.waitFor(() => expect(wrapper.text()).toContain(task.title))
  expect(post).toHaveBeenCalledExactlyOnceWith('/tasks/create', { body: {
    course_id: lesson.course_id, lesson_id: lesson.lesson_id, title: task.title,
    description: task.description, task_type: 'checkbox',
  } })
})

it('shows a cached student answer without a submission form', async () => {
  const answer = 'Первая строка\nВторая строка'
  const readTask = get.getMockImplementation()!
  get.mockImplementation(async (path: string) => path === '/tasks/student-tasks'
    ? success({ tasks: [{ ...task, answer_text: answer, completed: false, submission_status: 'returned' }] })
    : readTask(path))

  await openPage('student', '/tasks/task', true)
  await vi.waitFor(() => expect(wrapper.text()).toContain(answer))
  expect(wrapper.text()).toContain('На доработке')
  expect(wrapper.text()).toContain('Сдача текстовых заданий недоступна')
  expect(wrapper.find('form').exists()).toBe(false)
  expect(post).not.toHaveBeenCalled()
})

it('uses page numbers to save the complete roster and shows cached answers without review actions', async () => {
  const status: TaskStatus = {
    student_id: 'student', completed: false, answer_text: 'Ответ студента', submission_status: 'submitted',
  }
  const readTask = get.getMockImplementation()!
  get.mockImplementation(async (path: string, options) => {
    if (path === '/tasks/teacher-tasks') return success({ tasks: [task] })
    if (path === '/tasks/student-statuses') return success({ statuses: [status] })
    if (path === '/courses/course/students') {
      const { index, limit } = options.params.query
      expect(limit).toBe(100)
      if (index === 0) return success({
        index: 100, total: 101, students: Array.from({ length: 100 }, (_, i) => ({ user_id: `student-${i}` })),
      })
      expect(index).toBe(1)
      return success({ index: 2, total: 101, students: [{ user_id: 'student', first_name: 'Анна', last_name: 'Иванова' }] })
    }
    return readTask(path)
  })

  await openPage('teacher', '/tasks/task', true)
  await vi.waitFor(() => expect(wrapper.text()).toContain('Анна Иванова'))
  expect(wrapper.text()).toContain(status.answer_text)
  expect(wrapper.text()).toContain('Сдано, на проверке')
  expect(button('Принять')).toBeUndefined()
  expect(button('Вернуть на доработку')).toBeUndefined()
  expect(patch).not.toHaveBeenCalled()
})
