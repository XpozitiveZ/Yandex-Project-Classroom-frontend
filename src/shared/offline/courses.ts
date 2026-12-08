import { openDB, type DBSchema } from 'idb'
import { ref, shallowReactive } from 'vue'
import { apiClient } from '@/shared/api'
import { unwrap, ApiError } from '@/shared/api/unwrap'
import { isConnectionError, requestConnectionCheck } from '@/shared/api/connection'
import { getCourse, getCourseStudents, getCourseTasks, getLabAttempts, getLabDetails, getLessons, getStudentStatuses } from '@/shared/api/course-data'
import { useAuthStore } from '@/shared/auth/store'
import { isCheckboxTask, type TaskListItem } from '@/features/tasks/model'
import type { components } from '@/shared/api/types.gen'

type Schemas = components['schemas']
type Completion = { task_id: string; completed: boolean }
type Snapshot = {
  course: Schemas['Course']
  lessons: Schemas['Lesson'][]
  tasks: TaskListItem[]
  students?: Schemas['CourseStudent'][]
  statuses?: Record<string, Schemas['TaskStatus'][]>
  labs?: Record<string, { details?: Schemas['LabDetails']; attempts?: Schemas['LabAttempt'][] }>
}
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
export const completionRevision = ref(0)
export const syncState = ref<'idle' | 'pending' | 'syncing' | 'failed'>('idle')
const userRange = (user: string) => IDBKeyRange.bound([user], [user, []])
export const offlineUser = () => useAuthStore().user?.user_id ?? ''
export async function savedCourses(user: string) {
  return user ? (await db()).getAll('courses', userRange(user)) : []
}

export async function isCourseSaved(user: string, courseId: string) {
  return !!user && !!await (await db()).getKey('courses', [user, courseId])
}

const pendingSaves = shallowReactive(new Map<string, Promise<void>>())
const offlineKey = (courseId: string) => JSON.stringify([offlineUser(), courseId])
export const isSavingCourse = (courseId: string) => pendingSaves.has(offlineKey(courseId))

export function saveCourseOffline(courseId: string) {
  const key = offlineKey(courseId)
  const pending = pendingSaves.get(key)
  if (pending) return pending
  const download = saveCourseSnapshot(courseId).finally(() => pendingSaves.delete(key))
  pendingSaves.set(key, download)
  return download
}

async function saveCourseSnapshot(courseId: string) {
  const auth = useAuthStore()
  const sessionId = auth.sessionId
  const user = auth.user?.user_id
  if (!user) throw new Error('Войдите, чтобы сохранить курс офлайн')
  const checkSession = () => {
    if (auth.sessionId !== sessionId) throw new DOMException('Сессия изменилась', 'AbortError')
  }
  try {
    const [course, lessons] = await Promise.all([getCourse(courseId), getLessons(courseId)])
    checkSession()
    const teacher = course.teacher_id === user
    const tasks: TaskListItem[] = []
    const statuses: Snapshot['statuses'] = {}
    const labs: Snapshot['labs'] = {}
    const students = teacher ? await getCourseStudents(courseId) : undefined
    for (const lesson of lessons) {
      checkSession()
      if (lesson.lesson_id) tasks.push(...await getCourseTasks(courseId, lesson.lesson_id, teacher))
    }
    for (const task of tasks) {
      checkSession()
      if (task.task_type === 'lab') {
        const [details, attempts] = await Promise.all([getLabDetails(task.task_id), getLabAttempts(task.task_id)])
        labs[task.task_id] = { details, attempts }
      }
      if (teacher) {
        statuses[task.task_id] = await getStudentStatuses(task.task_id)
      }
    }
    const storage = await db()
    checkSession()
    await storage.put('courses', { course, lessons, tasks, students, statuses, labs }, [user, courseId])
    offlineRevision.value++
  } catch (error) {
    checkSession()
    if (isConnectionError(error)) requestConnectionCheck()
    throw error
  }
}

export async function forgetCourse(user: string, courseId: string) {
  if (!user) return
  await (await db()).delete('courses', [user, courseId])
  offlineRevision.value++
}

export async function updateSavedCourse(courseId: string, update: (snapshot: Snapshot) => void, user = offlineUser()) {
  if (!user || !courseId) return
  try {
    const tx = (await db()).transaction('courses', 'readwrite')
    const key: [string, string] = [user, courseId]
    const snapshot = await tx.store.get(key)
    if (snapshot) {
      update(snapshot)
      await tx.store.put(snapshot, key)
    }
    await tx.done
  } catch {
    // Успешный запрос к серверу остаётся доступен, даже если локальное хранилище недоступно.
  }
}

export function mergeById<T>(items: T[], item: T, key: keyof T) {
  return items.some(previous => previous[key] === item[key])
    ? items.map(previous => previous[key] === item[key] ? { ...previous, ...item } : previous)
    : [...items, item]
}

export async function withOffline<T>(
  online: () => Promise<T>,
  cached: (snapshots: Snapshot[]) => T | undefined,
  options?: { signal?: AbortSignal; remember?: (data: T, user: string) => Promise<unknown> },
): Promise<T> {
  const auth = useAuthStore()
  const sessionId = auth.sessionId
  const user = auth.user?.user_id ?? ''
  const checkSession = () => {
    options?.signal?.throwIfAborted()
    if (auth.sessionId !== sessionId) throw new DOMException('Сессия изменилась', 'AbortError')
  }
  let value: T
  try {
    checkSession()
    if (navigator.onLine === false) throw new TypeError('Offline')
    value = await online()
  } catch (error) {
    checkSession()
    if (!isConnectionError(error)) throw error
    requestConnectionCheck()
    const saved = cached(await savedCourses(user).catch(() => []))
    checkSession()
    if (saved === undefined) throw new Error('Эти данные пока недоступны офлайн')
    return saved
  }
  checkSession()
  await options?.remember?.(value, user)
  checkSession()
  return value
}

export async function overlayCompletion(user: string, tasks: Snapshot['tasks']) {
  if (!user) return tasks
  const jobs = await db().then(storage => storage.getAll('completion', userRange(user))).catch(() => [])
  const pending = new Map(jobs.map(job => [job.task_id, job.completed]))
  return tasks.map(task => isCheckboxTask(task.task_type) && pending.has(task.task_id)
    ? { ...task, completed: pending.get(task.task_id) }
    : task)
}

let syncing: Promise<void> | undefined
let syncingSession: number | undefined
export async function queueCompletion(body: Completion) {
  const auth = useAuthStore()
  const sessionId = auth.sessionId
  const user = auth.user?.user_id
  if (!user) throw new Error('Войдите, чтобы изменить статус')
  const storage = await db()
  if (auth.sessionId !== sessionId) throw new DOMException('Сессия изменилась', 'AbortError')
  await storage.put('completion', { ...body, revision: crypto.randomUUID() }, [user, body.task_id])
  if (auth.sessionId === sessionId && syncingSession !== sessionId) syncState.value = 'pending'
}

export function syncCompletion(retryFailed = false): Promise<void> {
  const auth = useAuthStore()
  const sessionId = auth.sessionId
  const user = auth.user?.user_id
  const isCurrentSession = () => auth.sessionId === sessionId
  if (!user) {
    syncState.value = 'idle'
    return Promise.resolve()
  }
  if (syncing) {
    if (sessionId !== syncingSession) syncState.value = 'idle'
    return syncing.then(() => {
      if (isCurrentSession()) return syncCompletion(retryFailed)
    })
  }
  syncingSession = sessionId
  syncing = (async () => {
    const storage = await db()
    const retried = new Set<string>()
    while (isCurrentSession()) {
      const jobs = await storage.getAll('completion', userRange(user))
      if (!isCurrentSession()) return
      if (!jobs.length) { syncState.value = 'idle'; return }
      const job = jobs.find(item => !item.failed || (retryFailed && !retried.has(item.revision)))
      if (!job) { syncState.value = 'failed'; return }
      if (!navigator.onLine) { syncState.value = 'pending'; return }
      syncState.value = 'syncing'
      try {
        unwrap(await apiClient.PATCH('/tasks/task/changestatus', { body: { task_id: job.task_id, completed: job.completed } }))
      } catch (error) {
        if (!isCurrentSession()) return
        const unavailable = isConnectionError(error)
        if (unavailable) requestConnectionCheck()
        if (unavailable || !(error instanceof ApiError) || !error.status || error.status === 401) {
          syncState.value = 'pending'
          return
        }
        const tx = storage.transaction('completion', 'readwrite')
        const key: [string, string] = [user, job.task_id]
        if ((await tx.store.get(key))?.revision === job.revision) await tx.store.put({ ...job, failed: true }, key)
        await tx.done
        retried.add(job.revision)
        continue
      }
      if (!isCurrentSession()) return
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
      if (isCurrentSession()) completionRevision.value++
    }
  })().catch(() => {
    if (isCurrentSession()) syncState.value = 'failed'
  }).finally(() => {
    syncing = undefined
    syncingSession = undefined
  })
  return syncing
}
