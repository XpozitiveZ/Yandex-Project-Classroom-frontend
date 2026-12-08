// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '@/app/App.vue'
import router from '@/app/router'
import { useAuthStore } from '@/shared/auth/store'
import { taskKeys, type TaskStatus } from '../queries'

const { get, post, patch } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))
vi.mock('@/shared/api', () => ({ apiClient: { GET: get, POST: post, PATCH: patch } }))

const course = { course_id: 'course', teacher_id: 'teacher' }
const lesson = { lesson_id: 'lesson', course_id: course.course_id, title: 'Урок' }
const task = { ...lesson, task_id: 'task', task_type: 'text', title: 'Пересказ', description: 'Условие задания' } as const
const success = (data: unknown) => ({ data, response: new Response() })
const conflict = () => ({ error: { error: 'Conflict' }, response: new Response(null, { status: 409 }) })
let queryClient: QueryClient
let wrapper: VueWrapper

beforeEach(() => {
  vi.resetAllMocks()
  get.mockImplementation(async (path: string) => {
    switch (path) {
      case '/courses/course': return success({ course })
      case '/lessons/lesson': return success({ lesson })
      case '/tasks/task': return success({ task })
      default: throw new Error(`Unexpected GET ${path}`)
    }
  })
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})

afterEach(() => {
  wrapper?.unmount()
  queryClient.clear()
})

async function openPage(user_id: string, path: string) {
  const pinia = createPinia()
  useAuthStore(pinia).setTokens('access', 'refresh', {
    user_id, email: '', first_name: '', last_name: '', is_superuser: false,
  })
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

it('loads the latest student status after a conflict and resubmits an edited multiline answer', async () => {
  let studentTask: TaskStatus = { student_id: 'student', completed: false }
  const readTask = get.getMockImplementation()!
  get.mockImplementation(async (path: string) => path === '/tasks/student-tasks'
    ? success({ tasks: [{ ...task, ...studentTask }] })
    : readTask(path))
  post.mockImplementationOnce(async () => {
    studentTask = { ...studentTask, answer_text: 'Старый ответ', submission_status: 'returned', submission_version: 1 }
    return conflict()
  }).mockResolvedValueOnce(success({ submission_status: 'submitted', submission_version: 2 }))

  await openPage('student', '/tasks/task')
  await vi.waitFor(() => expect(wrapper.text()).toContain('Не сдано'))
  expect(button('Сдать')?.disabled).toBe(true)
  await wrapper.get('textarea').setValue('я'.repeat(10_001))
  expect(button('Сдать')?.disabled).toBe(true)
  const answer = 'Первая строка\nВторая строка'
  await wrapper.get('textarea').setValue(answer)
  await wrapper.get('form').trigger('submit')

  await vi.waitFor(() => expect(button('Сдать повторно')?.disabled).toBe(false))
  expect(wrapper.text()).toContain('На доработке')
  expect(wrapper.get('textarea').element.value).toBe(answer)
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.text()).toContain('Сдано, на проверке'))
  expect(wrapper.text()).toContain(answer)
  expect(wrapper.find('textarea').exists()).toBe(false)
  expect(post.mock.calls).toEqual(Array.from({ length: 2 }, () => ['/tasks/task/submit', { body: { task_id: task.task_id, answer_text: answer } }]))
  expect(patch).not.toHaveBeenCalled()
})

it('uses the refreshed submission version when a teacher returns and then accepts an answer', async () => {
  let status: TaskStatus = {
    student_id: 'student', completed: false, answer_text: 'Ответ студента', submission_status: 'submitted', submission_version: 1,
  }
  const readTask = get.getMockImplementation()!
  get.mockImplementation(async (path: string, options) => {
    if (path === '/tasks/student-statuses') return success({ statuses: [status] })
    if (path === '/courses/course/students') return success(options.params.query.index === 0
      ? { index: 100, total: 101, students: Array.from({ length: 100 }, (_, i) => ({ user_id: `student-${i}` })) }
      : { index: 101, total: 101, students: [{ user_id: 'student', first_name: 'Анна', last_name: 'Иванова', email: 'anna@example.test' }] })
    return readTask(path)
  })
  patch.mockImplementationOnce(async () => {
    status = { ...status, answer_text: 'Новая версия ответа', submission_version: 2 }
    return conflict()
  }).mockImplementation(async (_path, { body }) => {
    status = { ...status, submission_status: body.accepted ? 'accepted' : 'returned', completed: body.accepted }
    return success(status)
  })

  await openPage('teacher', '/tasks/task')
  await vi.waitFor(() => expect(wrapper.text()).toContain('Анна Иванова'))
  button('Вернуть на доработку')!.click()
  await vi.waitFor(() => expect(wrapper.text()).toContain('Новая версия ответа'))
  await vi.waitFor(() => expect(button('Вернуть на доработку')?.disabled).toBe(false))
  button('Вернуть на доработку')!.click()
  await vi.waitFor(() => expect(wrapper.text()).toContain('На доработке'))
  expect(button('Принять')).toBeUndefined()

  status = { ...status, submission_status: 'submitted', submission_version: 3 }
  await queryClient.invalidateQueries({ queryKey: taskKeys.statuses(task.task_id) })
  await vi.waitFor(() => expect(button('Принять')?.disabled).toBe(false))
  button('Принять')!.click()
  await vi.waitFor(() => expect(wrapper.text()).toContain('Принято'))
  expect(patch.mock.calls.map(([path, { body }]) => [path, body])).toEqual([
    ['/tasks/task/review', { task_id: 'task', student_id: 'student', submission_version: 1, accepted: false }],
    ['/tasks/task/review', { task_id: 'task', student_id: 'student', submission_version: 2, accepted: false }],
    ['/tasks/task/review', { task_id: 'task', student_id: 'student', submission_version: 3, accepted: true }],
  ])
})
