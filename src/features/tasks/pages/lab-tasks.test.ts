// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '@/app/App.vue'
import router from '@/app/router'
import { useAuthStore } from '@/shared/auth/store'
import type { LabAttempt, LabDetails } from '../labModel'
import { taskKeys, type TaskStatus } from '../queries'

const { get, post, patch, put } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/shared/api', () => ({ apiClient: { GET: get, POST: post, PATCH: patch, PUT: put } }))

const course = { course_id: 'course', teacher_id: 'teacher' }
const lesson = { lesson_id: 'lesson', course_id: course.course_id, title: 'Урок' }
const task = { ...lesson, task_id: 'lab', title: 'Лабораторная', task_type: 'lab', description: 'Создайте ВМ', max_score: 20 }
const image = 'ubuntu-cloud.img'
const workerImage = 'worker.img'
const template = 'virtual-machines'
const success = (data: unknown, status = 200) => ({ data, response: new Response(null, { status }) })
const conflict = () => ({ error: { error: 'Conflict' }, response: new Response(null, { status: 409 }) })
const attemptBase = {
  attempt_id: 'attempt', task_id: task.task_id, student_id: 'student', checkpoint_version: 1,
  repository_url: 'https://github.com/student/cloud-maker', submitted_at: '2026-12-08T10:00:00Z',
}
const button = (label: string) => [...document.querySelectorAll('button')].find(el => el.textContent?.trim() === label)
let qc: QueryClient
let wrapper: VueWrapper
let checkpoint: number
let taskMaximum: number
let attempts: LabAttempt[]
let provisioning: LabDetails['provisioning_status']
let grades: TaskStatus[]

beforeEach(() => {
  vi.resetAllMocks()
  checkpoint = 1
  taskMaximum = task.max_score
  attempts = []
  provisioning = 'ready'
  grades = [{ student_id: 'student', completed: false, max_score: 20 }]
  get.mockImplementation(async (path: string) => {
    switch (path) {
      case '/courses/course': return success({ course })
      case '/courses/course/students': return success({ students: [{ user_id: 'student', first_name: 'Мария' }] })
      case '/lessons/lesson': return success({ lesson })
      case '/tasks/task': return success({ task: { ...task, max_score: taskMaximum } })
      case '/tasks/teacher-tasks': return success({ tasks: [task] })
      case '/tasks/student-tasks': return success({ tasks: [{ ...task, ...grades[0] }] })
      case '/tasks/student-statuses': return success({ statuses: grades })
      case '/tasks/lab/templates': return success({ templates: [{ id: template, title: 'Virtual Machines', images: [image, workerImage] }] })
      case '/tasks/lab': return success({
        template, image, checkpoint_version: checkpoint, network: 'isolated', timeout_seconds: 900,
        worker_image: workerImage, max_score: taskMaximum, provisioning_status: provisioning,
      })
      case '/tasks/lab/attempts': return success({ attempts })
      default: throw new Error(`Unexpected GET ${path}`)
    }
  })
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})

afterEach(() => { wrapper?.unmount(); qc.clear() })

async function openPage(user_id: string, path: string) {
  const pinia = createPinia()
  useAuthStore(pinia).setTokens('access', 'refresh', { user_id, email: '', first_name: '', last_name: '', is_superuser: false })
  await router.push(path)
  wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, [VueQueryPlugin, { queryClient: qc }], router] } })
}

function enter(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function chooseFile(selector: string, name: string, content: string) {
  const input = document.querySelector<HTMLInputElement>(selector)!
  const file = new File([content], name)
  Object.defineProperty(input, 'files', { configurable: true, value: [file] })
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

async function chooseOption(selector: string, label: string) {
  const control = () => document.querySelector<HTMLElement>(`${selector} .n-base-selection`)
  await vi.waitFor(() => expect(control()).not.toBeNull())
  control()!.click()
  const option = () => Array.from(document.querySelectorAll<HTMLElement>('.n-base-select-option'))
    .reverse().find(option => option.textContent?.trim() === label)
  await vi.waitFor(() => expect(option()).toBeDefined())
  option()!.click()
  await vi.waitFor(() => expect(control()?.textContent?.trim()).toBe(label))
}

it('creates a graded lab, resets the checkpoint and lets the teacher set a zero grade', async () => {
  attempts = [{ ...attemptBase, status: 'passed', verdict: 'OK', score: 5, max_score: 5 }]
  post.mockImplementation(async (path: string) => {
    if (path === '/tasks/create') return success({ task_id: task.task_id })
    if (path === '/tasks/lab/checkpoint/reset') {
      provisioning = 'not_prepared'
      return success({ checkpoint_version: ++checkpoint, provisioning_status: provisioning })
    }
    throw new Error(`Unexpected POST ${path}`)
  })
  patch.mockImplementation(async (_path, { body }) => {
    grades = [{ student_id: body.student_id, score: body.score, completed: body.completed, max_score: 20 }]
    return success(grades[0])
  })
  await openPage('teacher', '/lessons/lesson')
  await vi.waitFor(() => expect(button('Добавить задание')).toBeDefined())
  button('Добавить задание')!.click()
  await vi.waitFor(() => expect(document.querySelector('.n-modal input[value="lab"]')).toBeTruthy())
  expect(document.querySelector('.n-modal .template-select')).toBeNull()
  const modal = document.querySelector('.n-modal')!
  enter(modal.querySelector<HTMLInputElement>('input[placeholder="Название"]')!, task.title)
  enter(modal.querySelector<HTMLTextAreaElement>('textarea')!, task.description)
  modal.querySelector<HTMLInputElement>('input[value="lab"]')!.click()
  await vi.waitFor(() => expect(document.querySelector('.n-modal input[accept=".py"]')).toBeTruthy())
  expect(document.querySelector('.n-modal .template-select')?.textContent).toContain('Virtual Machines')
  expect(button('Создать')?.disabled).toBe(true)
  chooseFile('.n-modal input[accept=".py"]', 'check.py', 'print("проверка")\n')
  chooseFile('.n-modal input[accept=".sh"]', 'setup.sh', 'echo setup\n')
  expect(button('Создать')?.disabled).toBe(true)
  enter(modal.querySelector<HTMLInputElement>('input[aria-label="Максимальный балл"]')!, '20')
  enter(modal.querySelector<HTMLInputElement>('input[aria-label="Лимит времени в секундах"]')!, '720')
  await chooseOption('.n-modal [aria-label="Образ"]', image)
  await chooseOption('.n-modal [aria-label="Дополнительный образ Worker"]', workerImage)
  await vi.waitFor(() => expect(button('Создать')?.disabled).toBe(false))
  button('Создать')!.click()
  await vi.waitFor(() => expect(post).toHaveBeenCalledWith('/tasks/create', { body: {
    course_id: course.course_id, lesson_id: lesson.lesson_id, title: task.title, description: task.description, task_type: 'lab', max_score: 20,
    lab: { template, image, worker_image: workerImage, network: 'isolated', timeout_seconds: 720, packages: [],
      check_script: 'print("проверка")\n', setup_script: 'echo setup\n' },
  } }))

  await router.push('/tasks/lab')
  await vi.waitFor(() => expect(wrapper.text()).toContain('OK · Проверка завершена'))
  expect(wrapper.text()).toContain('Мария')
  button('Начать с чистого образа')!.click()
  await vi.waitFor(() => expect(document.querySelector('.n-popconfirm .n-button--primary-type')).toBeTruthy())
  document.querySelector<HTMLButtonElement>('.n-popconfirm .n-button--primary-type')!.click()
  await vi.waitFor(() => expect(wrapper.text()).toContain('Версия контрольной точки2'))
  expect(wrapper.text()).toContain('ВМ не подготовлена')
  expect(post).toHaveBeenCalledWith('/tasks/lab/checkpoint/reset', { body: { task_id: task.task_id } })

  button('Выставить оценку')!.click()
  await vi.waitFor(() => expect(document.querySelector('.n-modal input[aria-label="Баллы студента"]')).toBeTruthy())
  enter(document.querySelector<HTMLInputElement>('.n-modal input[aria-label="Баллы студента"]')!, '0')
  await vi.waitFor(() => expect(button('Сохранить оценку')?.disabled).toBe(false))
  button('Сохранить оценку')!.click()
  await vi.waitFor(() => expect(wrapper.text()).toContain('0 / 20'))
  expect(patch).toHaveBeenCalledExactlyOnceWith('/tasks/task/grade', { body: {
    task_id: task.task_id, student_id: 'student', score: 0, completed: false,
  } })
})

it('filters attempt history by student and status and opens it from the grade list', async () => {
  const secondRepository = 'https://github.com/student/another-solution'
  const otherStudentRepository = 'https://github.com/other/cloud-maker'
  grades.push({ student_id: 'other', completed: false }, { student_id: 'no-attempts', completed: false })
  attempts = [
    { ...attemptBase, status: 'queued' },
    { ...attemptBase, attempt_id: 'older', status: 'passed', repository_url: secondRepository },
    { ...attemptBase, attempt_id: 'other', status: 'passed', student_id: 'other', repository_url: otherStudentRepository },
  ]
  await openPage('teacher', '/tasks/lab')
  const history = () => wrapper.get('section[aria-label="Попытки студентов"]')
  const repositories = () => history().findAll('a').map(link => link.attributes('href'))
  await vi.waitFor(() => expect(repositories()).toEqual([attemptBase.repository_url, secondRepository, otherStudentRepository]))
  await wrapper.get('button[aria-label="Попытки студента Мария"]').trigger('click')
  expect(document.activeElement).toBe(history().element)
  expect(repositories()).toEqual([attemptBase.repository_url, secondRepository])

  await chooseOption('[aria-label="Статус проверки"]', 'В очереди')
  await vi.waitFor(() => expect(repositories()).toEqual([attemptBase.repository_url]))

  await wrapper.get('button[aria-label="Попытки студента other"]').trigger('click')
  expect(repositories()).toEqual([otherStudentRepository])
  await wrapper.get('button[aria-label="Попытки студента no-attempts"]').trigger('click')
  expect(history().text()).toContain('По выбранным фильтрам попыток нет')
  expect(repositories()).toEqual([])
})

it('waits for provisioning, refreshes both endpoints on conflict, and shows attempt score separately from the grade', async () => {
  const repository = attemptBase.repository_url
  const revision = 'a'.repeat(40)
  const attempt: LabAttempt = { ...attemptBase, revision, status: 'queued' }
  provisioning = 'preparing'
  post.mockImplementationOnce(async () => { provisioning = 'not_prepared'; return conflict() })
    .mockImplementationOnce(async () => { attempts = [attempt]; return success(attempt, 202) })
  await openPage('student', '/tasks/lab')
  await vi.waitFor(() => expect(wrapper.text()).toContain('ВМ не подготовлена'))
  expect(button('Отправить на проверку')).toBeUndefined()
  provisioning = 'ready'
  await qc.invalidateQueries({ queryKey: taskKeys.lab(task.task_id) })
  expect(wrapper.text()).not.toContain('Отметить выполненным')
  await wrapper.get('input[aria-label="Публичный репозиторий GitHub"]').setValue('https://other.example/student/cloud-maker')
  expect(button('Отправить на проверку')?.disabled).toBe(true)
  await wrapper.get('input[aria-label="Публичный репозиторий GitHub"]').setValue(repository)
  await wrapper.get('input[aria-label="SHA коммита"]').setValue(revision)
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.text()).toContain('ВМ не подготовлена'))
  expect(get.mock.calls.filter(([path]) => path === '/tasks/lab/attempts')).toHaveLength(2)

  provisioning = 'ready'
  await qc.invalidateQueries({ queryKey: taskKeys.lab(task.task_id) })
  chooseFile('input[accept=".env"]', '.env', 'PORT=8080\n')
  await vi.waitFor(() => expect(button('Отправить на проверку')?.disabled).toBe(false))
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.text()).toContain('В очереди'))
  expect(button('Отправить на проверку')).toBeUndefined()
  expect(button('Использовать репозиторий')).toBeUndefined()
  expect(post).toHaveBeenLastCalledWith('/tasks/lab/submit', { body: {
    task_id: task.task_id, repository_url: repository, revision, env_file: 'PORT=8080\n',
  } })

  attempts = [{ ...attempt, status: 'running', phase: 'checking', test_number: 2, test_total: 3 }]
  await qc.invalidateQueries({ queryKey: taskKeys.labAttempts(task.task_id) })
  await vi.waitFor(() => expect(wrapper.text()).toContain('Тест 2 из 3'))
  expect(wrapper.get('[role="progressbar"][aria-label="Доля завершённых тестов"]').attributes('aria-valuenow')).toBe('33')
  grades = [{ student_id: 'student', completed: false, score: 13, max_score: 20 }]
  attempts = [{ ...attempt, status: 'passed', verdict: 'OK', score: 0, max_score: 5, message: 'Диагностика преподавателя' }]
  await qc.invalidateQueries({ queryKey: taskKeys.labAttempts(task.task_id) })
  await vi.waitFor(() => expect(wrapper.text()).toContain('Итоговая оценка · 13 / 20'))
  expect(wrapper.text()).toContain('Баллы проверки · 0 / 5')
  expect(wrapper.text()).toContain('Не выполнено')
  expect(wrapper.text()).not.toContain('Диагностика преподавателя')
  expect(wrapper.find('[role="progressbar"][aria-label="Доля завершённых тестов"]').exists()).toBe(false)

  const repositoryField = wrapper.get<HTMLInputElement>('input[aria-label="Публичный репозиторий GitHub"]')
  await repositoryField.setValue('')
  button('Использовать репозиторий')!.click()
  await vi.waitFor(() => expect(repositoryField.element.value).toBe(repository))
  expect(document.activeElement).toBe(repositoryField.element)
  expect(wrapper.get<HTMLInputElement>('input[aria-label="SHA коммита"]').element.value).toBe('')
  expect(post).toHaveBeenCalledTimes(2)
})

it('updates the maximum score after a rejected attempt to lower it below a saved grade', async () => {
  grades = [{ student_id: 'student', completed: true, score: 13, max_score: 20 }]
  put.mockResolvedValueOnce(conflict()).mockImplementationOnce(async (_path, { body }) => {
    taskMaximum = body.max_score
    grades = grades.map(grade => ({ ...grade, max_score: taskMaximum }))
    return success({})
  })
  await openPage('teacher', '/tasks/lab')
  await vi.waitFor(() => expect(wrapper.text()).toContain('13 / 20'))
  button('Редактировать')!.click()
  const maximum = () => document.querySelector<HTMLInputElement>('.n-modal input[aria-label="Максимальный балл"]')!
  await vi.waitFor(() => expect(maximum()?.value).toBe('20'))
  enter(maximum(), '10')
  button('Сохранить')!.click()
  await vi.waitFor(() => expect(document.body.textContent).toContain('Максимальный балл ниже уже выставленной оценки'))
  expect(wrapper.text()).toContain('13 / 20')
  enter(maximum(), '25')
  button('Сохранить')!.click()
  await vi.waitFor(() => expect(wrapper.text()).toContain('13 / 25'))
  expect(put).toHaveBeenLastCalledWith('/tasks/task/update', { body: {
    task_id: task.task_id, title: task.title, description: task.description, max_score: 25,
  } })
})
