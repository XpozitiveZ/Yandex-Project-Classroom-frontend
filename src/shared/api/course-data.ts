import { apiClient } from '@/shared/api'
import { ApiError, unwrap } from './unwrap'
import type { components } from './types.gen'

export async function getCourse(course_id: string, signal?: AbortSignal) {
  const course = unwrap(await apiClient.GET('/courses/course', { params: { query: { course_id } }, signal })).course
  if (!course) throw new ApiError('Сервер не вернул данные курса', 502)
  return { ...course, course_id }
}

export async function getLessons(course_id: string, signal?: AbortSignal) {
  const { lessons } = unwrap(await apiClient.GET('/lessons/lessons', { params: { query: { course_id } }, signal }))
  return (lessons ?? []).map(lesson => ({ ...lesson, course_id }))
}

export async function getCourseTasks(course_id: string, lesson_id: string | undefined, teacher: boolean, signal?: AbortSignal) {
  const params = { query: { course_id, lesson_id } }
  const result = teacher ? unwrap(await apiClient.GET('/tasks/teacher-tasks', { params, signal })) :
    unwrap(await apiClient.GET('/tasks/student-tasks', { params, signal }))
  return (result.tasks ?? []).map(task => ({ ...task, course_id, lesson_id: task.lesson_id ?? lesson_id }))
}

export async function getCourseStudents(course_id: string, signal?: AbortSignal) {
  const students: components['schemas']['CourseStudent'][] = []
  const limit = 100
  let index = 0
  while (true) {
    const page = unwrap(await apiClient.GET('/courses/course/students', {
      params: { query: { course_id, index, limit } },
      signal,
    }))
    const items = page.students ?? []
    students.push(...items)
    const next = page.index ?? index + items.length
    if (!items.length || next <= index || (page.total === undefined ? items.length < limit : next >= page.total)) {
      return students
    }
    index = next
  }
}

export async function getStudentStatuses(task_id: string, signal?: AbortSignal) {
  return unwrap(await apiClient.GET('/tasks/student-statuses', { params: { query: { task_id } }, signal })).statuses ?? []
}

export async function getLabDetails(task_id: string, signal?: AbortSignal) {
  return unwrap(await apiClient.GET('/tasks/lab', { params: { query: { task_id } }, signal }))
}

export async function getLabAttempts(task_id: string, signal?: AbortSignal) {
  return unwrap(await apiClient.GET('/tasks/lab/attempts', { params: { query: { task_id } }, signal })).attempts ?? []
}
