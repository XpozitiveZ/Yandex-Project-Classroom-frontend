import 'fake-indexeddb/auto'
import { QueryClient } from '@tanstack/vue-query'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { hydrateOfflineCourses } from '@/app/hydrateOfflineCourses'
import { connectionCheck, serverUnavailable } from '@/shared/api/connection'
import { ApiError } from '@/shared/api/unwrap'
import { useAuthStore } from '@/shared/auth/store'
import type { TaskStatus } from '@/features/tasks/queries'

const { get, patch } = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }))
vi.mock('@/shared/api', () => ({ apiClient: { GET: get, PATCH: patch } }))
import { forgetCourse, overlayCompletion, queueCompletion, saveCourseOffline, savedCourses, syncCompletion, updateSavedCourse, withOffline } from './courses'

it('downloads a course, isolates accounts and syncs only the latest offline status', async () => {
  const connection = { onLine: true }
  vi.stubGlobal('navigator', connection)
  vi.stubGlobal('localStorage', { setItem: vi.fn() })
  const login = (user_id: string) => useAuthStore().setTokens('access', 'refresh', {
    user_id, email: '', first_name: '', last_name: '', is_superuser: false,
  })
  const ok = (data: unknown) => ({ response: new Response(), data })
  try {
    setActivePinia(createPinia())
    login('student')
    get.mockResolvedValueOnce(ok({ course: { course_id: 'c', teacher_id: 'teacher' } }))
      .mockResolvedValueOnce(ok({ lessons: [{ lesson_id: 'l' }] }))
      .mockResolvedValueOnce(ok({ tasks: [{ task_id: 't', lesson_id: 'l', completed: false }] }))
    await saveCourseOffline('c')
    connection.onLine = false
    expect(await withOffline(() => Promise.reject(new Error('unexpected request')), copies => copies[0]?.course.course_id)).toBe('c')
    expect(await savedCourses('another')).toEqual([])
    await queueCompletion({ task_id: 't', completed: true })
    await queueCompletion({ task_id: 't', completed: false })
    await syncCompletion()
    expect(patch).not.toHaveBeenCalled()
    login('another')
    expect(await overlayCompletion('another', [{ task_id: 't', completed: true }])).toEqual([{ task_id: 't', completed: true }])
    connection.onLine = true
    await syncCompletion()
    expect(patch).not.toHaveBeenCalled()
    login('student')
    patch.mockResolvedValue(ok({}))
    await syncCompletion()
    expect(patch).toHaveBeenCalledTimes(1)
    expect(patch).toHaveBeenCalledWith('/tasks/task/changestatus', { body: { task_id: 't', completed: false } })
    expect((await savedCourses('student'))[0]?.tasks[0]?.completed).toBe(false)
    await forgetCourse('student', 'c')
    expect(await savedCourses('student')).toEqual([])
  } finally {
    vi.unstubAllGlobals()
  }
})

it('hydrates the last received teacher state in a fresh query client when the browser is online and the API times out', async () => {
  const user = 'offline-teacher'
  const courseId = 'c'
  const roster = [{ user_id: 's', first_name: 'Студент' }]
  const lesson = { lesson_id: 'l', course_id: courseId, title: 'Урок' }
  const statuses: TaskStatus[] = [{ student_id: 's', completed: false, answer_text: 'Новый ответ', submission_status: 'submitted' }]
  const ok = (data: unknown) => ({ response: new Response(), data })
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('localStorage', { setItem: vi.fn() })
  setActivePinia(createPinia())
  useAuthStore().setTokens('access', 'refresh', { user_id: user, email: '', first_name: '', last_name: '', is_superuser: false })
  get.mockReset().mockResolvedValueOnce(ok({ course: { course_id: courseId, teacher_id: user } }))
    .mockResolvedValueOnce(ok({ lessons: [lesson] }))
    .mockResolvedValueOnce(ok({ students: roster }))
    .mockResolvedValueOnce(ok({ tasks: [{ task_id: 't', lesson_id: 'l', task_type: 'text' }] }))
    .mockResolvedValueOnce(ok({ statuses: [] }))

  const client = new QueryClient()
  try {
    await saveCourseOffline(courseId)
    const readStatuses = (request: () => Promise<typeof statuses>) => withOffline(
      request,
      snapshots => snapshots.find(item => item.course.course_id === courseId)?.statuses?.t,
      { remember: (rows, account) => updateSavedCourse(courseId, snapshot => { snapshot.statuses = { t: rows } }, account) },
    )
    await readStatuses(async () => statuses)
    const checksBeforeFailure = connectionCheck.value
    await expect(readStatuses(async () => { throw new ApiError('Timeout', 408) })).resolves.toEqual(statuses)
    await expect(readStatuses(async () => { throw new ApiError('Forbidden', 403) })).rejects.toMatchObject({ status: 403 })
    expect(connectionCheck.value).toBe(checksBeforeFailure + 1)
    expect(serverUnavailable.value).toBe(false)
    expect(navigator.onLine).toBe(true)

    await hydrateOfflineCourses(client, user)
    expect(client.getQueryData(['courses', 'detail', courseId, 'students'])).toEqual(roster)
    expect(client.getQueryData(['lessons', 'detail', 'l'])).toEqual(lesson)
    expect(client.getQueryData(['tasks', 'detail', 't', 'statuses'])).toEqual(statuses)

    await forgetCourse(user, courseId)
    client.clear()
    await hydrateOfflineCourses(client, user)
    expect(client.getQueryCache().getAll()).toHaveLength(0)
  } finally {
    client.clear()
    await forgetCourse(user, courseId)
    vi.unstubAllGlobals()
  }
})

it('keeps a new task status queued while the previous status is being sent', async () => {
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('localStorage', { setItem: vi.fn() })
  setActivePinia(createPinia())
  useAuthStore().setTokens('access', 'refresh', {
    user_id: 'student-two', email: '', first_name: '', last_name: '', is_superuser: false,
  })

  const ok = { response: new Response(), data: {} }
  let finishFirst!: (result: typeof ok) => void
  const firstResponse = new Promise<typeof ok>(resolve => { finishFirst = resolve })
  patch.mockReset().mockReturnValueOnce(firstResponse).mockResolvedValue(ok)
  try {
    await queueCompletion({ task_id: 't', completed: true })
    const firstSync = syncCompletion()
    await vi.waitFor(() => expect(patch).toHaveBeenCalledTimes(1))

    await queueCompletion({ task_id: 't', completed: false })
    const secondSync = syncCompletion()
    expect(await overlayCompletion('student-two', [{ task_id: 't', completed: true }]))
      .toEqual([{ task_id: 't', completed: false }])

    finishFirst(ok)
    await Promise.all([firstSync, secondSync])
    expect(patch.mock.calls.map(([, options]) => options.body.completed)).toEqual([true, false])
    expect(await overlayCompletion('student-two', [{ task_id: 't', completed: true }]))
      .toEqual([{ task_id: 't', completed: true }])
  } finally {
    finishFirst(ok)
    vi.unstubAllGlobals()
  }
})
