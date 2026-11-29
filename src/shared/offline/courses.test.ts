import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { useAuthStore } from '@/shared/auth/store'

const { get, patch } = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }))
vi.mock('@/shared/api', () => ({ apiClient: { GET: get, PATCH: patch } }))
import { downloadCourse, forgetCourse, overlayCompletion, queueCompletion, savedCourses, syncCompletion, withOffline } from './courses'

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
    await downloadCourse('c', () => {})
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
