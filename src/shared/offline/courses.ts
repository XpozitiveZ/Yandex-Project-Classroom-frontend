import { openDB, type DBSchema } from 'idb'
import { ref } from 'vue'
import { apiClient } from '@/shared/api'
import { unwrap, ApiError } from '@/shared/api/unwrap'
import { useAuthStore } from '@/shared/auth/store'
import type { components } from '@/shared/api/types.gen'

type Schemas = components['schemas']
type Completion = { task_id: string; completed: boolean }
type Snapshot = { course: Schemas['Course']; lessons: Schemas['Lesson'][]; tasks: Schemas['StudentTask'][] }
type Job = Completion & { revision: string; failed?: boolean }
interface OfflineDB extends DBSchema {
  courses: { key: [string, string]; value: Snapshot }
  completion: { key: [string, string]; value: Job }
}
let database: ReturnType<typeof openDB<OfflineDB>> | undefined
function db() {
  return database ??= openDB<OfflineDB>('classroom-offline', 1, {
    upgrade(database) {
      database.createObjectStore('courses')
      database.createObjectStore('completion')
    },
  }).catch((error) => { database = undefined; throw error })
}

export const offlineRevision = ref(0)
export const syncState = ref<'idle' | 'pending' | 'syncing' | 'failed'>('idle')
const userRange = (user: string) => IDBKeyRange.bound([user], [user, []])
export const offlineUser = () => useAuthStore().user?.user_id ?? ''
export async function savedCourses(user: string) {
  return user ? (await db()).getAll('courses', userRange(user)) : []
}

export async function downloadCourse(courseId: string, progress: (done: number, total: number) => void) {
  const user = offlineUser()
  if (!user) throw new Error('Войдите, чтобы скачать курс')
  const query = { course_id: courseId }
  const course = unwrap(await apiClient.GET('/courses/course', { params: { query } })).course
  if (!course || offlineUser() !== user) throw new Error('Не удалось скачать курс')
  const teacher = course.teacher_id === user
  const lessons = unwrap(await apiClient.GET('/lessons/lessons', { params: { query } })).lessons ?? []
  const tasks: Snapshot['tasks'] = []
  progress(0, lessons.length)
  for (const [index, lesson] of lessons.entries()) {
    if (offlineUser() !== user) throw new Error('Сессия изменилась')
    const params = { query: { ...query, lesson_id: lesson.lesson_id } }
    const result = teacher ? unwrap(await apiClient.GET('/tasks/teacher-tasks', { params })) :
      unwrap(await apiClient.GET('/tasks/student-tasks', { params }))
    tasks.push(...(result.tasks ?? []))
    progress(index + 1, lessons.length)
  }
  if (offlineUser() !== user) throw new Error('Сессия изменилась')
  await (await db()).put('courses', { course, lessons, tasks }, [user, courseId])
  offlineRevision.value++
}

export async function forgetCourse(user: string, courseId: string) {
  if (!user) return
  await (await db()).delete('courses', [user, courseId])
  offlineRevision.value++
}

export async function withOffline<T>(online: () => Promise<T>, cached: (snapshots: Snapshot[]) => T | undefined): Promise<T> {
  const user = offlineUser()
  try {
    if (navigator.onLine === false) throw new TypeError('Offline')
    return await online()
  } catch (error) {
    if (!(error instanceof TypeError) && !(error instanceof ApiError && error.status === 503)) throw error
    const value = cached(await savedCourses(user))
    if (value === undefined) throw new Error('Нет связи с сервером, и эти данные не скачаны')
    return value
  }
}

export async function overlayCompletion(user: string, tasks: Snapshot['tasks']) {
  if (!user) return tasks
  const jobs = await (await db()).getAll('completion', userRange(user)).catch(() => [])
  const pending = new Map(jobs.map(job => [job.task_id, job.completed]))
  return tasks.map(task => task.task_id && pending.has(task.task_id) ? { ...task, completed: pending.get(task.task_id) } : task)
}

let syncing: Promise<void> | undefined
let syncingUser: string | undefined
export async function queueCompletion(body: Completion) {
  const user = offlineUser()
  if (!user) throw new Error('Войдите, чтобы изменить статус')
  await (await db()).put('completion', { ...body, revision: crypto.randomUUID() }, [user, body.task_id])
  offlineRevision.value++
  syncState.value = 'pending'
  void syncCompletion()
}

export function syncCompletion(retryFailed = false) {
  const user = offlineUser()
  if (syncing) {
    if (!user) syncState.value = 'idle'
    if (user && user !== syncingUser) {
      return syncing.then(() => {
        if (offlineUser() === user) return syncCompletion(retryFailed)
      })
    }
    return syncing
  }
  if (!user) { syncState.value = 'idle'; return Promise.resolve() }
  syncingUser = user
  syncing = (async () => {
    const storage = await db()
    let retry = retryFailed
    while (offlineUser() === user) {
      const jobs = await storage.getAll('completion', userRange(user))
      if (offlineUser() !== user) return
      if (!jobs.length) { syncState.value = 'idle'; return }
      const job = jobs.find(item => retry || !item.failed)
      if (!job) { syncState.value = 'failed'; return }
      if (!navigator.onLine) { syncState.value = 'pending'; return }
      syncState.value = 'syncing'
      try {
        unwrap(await apiClient.PATCH('/tasks/task/changestatus', { body: { task_id: job.task_id, completed: job.completed } }))
      } catch (error) {
        if (!(error instanceof ApiError) || !error.status || error.status === 401 || error.status >= 500) {
          if (offlineUser() === user) syncState.value = 'pending'
          return
        }
        const tx = storage.transaction('completion', 'readwrite')
        const key: [string, string] = [user, job.task_id]
        if ((await tx.store.get(key))?.revision === job.revision) await tx.store.put({ ...job, failed: true }, key)
        await tx.done
        retry = false
        continue
      }
      const tx = storage.transaction(['completion', 'courses'], 'readwrite')
      const key: [string, string] = [user, job.task_id]
      const store = tx.objectStore('courses')
      for (let cursor = await store.openCursor(userRange(user)); cursor; cursor = await cursor.continue()) {
        const snapshot = cursor.value
        if (snapshot.tasks.some(task => task.task_id === job.task_id)) {
          snapshot.tasks = snapshot.tasks.map(task => task.task_id === job.task_id ? { ...task, completed: job.completed } : task)
          await cursor.update(snapshot)
        }
      }
      const queue = tx.objectStore('completion')
      if ((await queue.get(key))?.revision === job.revision) await queue.delete(key)
      await tx.done
      offlineRevision.value++
    }
  })().catch(() => { if (offlineUser() === user) syncState.value = 'failed' }).finally(() => { syncing = undefined; syncingUser = undefined })
  return syncing
}
