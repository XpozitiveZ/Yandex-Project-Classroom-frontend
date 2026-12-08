import type { QueryClient } from '@tanstack/vue-query'
import { courseKeys } from '@/features/courses/queries'
import { lessonKeys } from '@/features/lessons/queries'
import { taskKeys } from '@/features/tasks/queries'
import { overlayCompletion, savedCourses } from '@/shared/offline/courses'

export async function hydrateOfflineCourses(client: QueryClient, user: string) {
  const snapshots = await savedCourses(user).catch(() => [])
  if (!snapshots.length) return

  // Сохранённое состояние можно показать сразу и обновить обычным запросом.
  const initial = { updatedAt: 0 }
  client.setQueryData(courseKeys.list, snapshots.map(({ course }) => course), initial)
  for (const { course, lessons, tasks, students, statuses, labs } of snapshots) {
    const courseId = course.course_id
    if (!courseId) continue
    const teacher = course.teacher_id === user
    const courseTasks = teacher ? tasks : await overlayCompletion(user, tasks)
    client.setQueryData(courseKeys.detail(courseId), course, initial)
    client.setQueryData(lessonKeys.list(courseId), lessons, initial)
    if (teacher && students) client.setQueryData(courseKeys.students(courseId), students, initial)
    for (const lesson of lessons) {
      const lessonId = lesson.lesson_id
      if (!lessonId) continue
      client.setQueryData(lessonKeys.detail(lessonId), { ...lesson, course_id: courseId }, initial)
      client.setQueryData(taskKeys.list(courseId, lessonId, teacher), courseTasks.filter(task => task.lesson_id === lessonId), initial)
    }
    for (const task of courseTasks) {
      client.setQueryData(taskKeys.detail(task.task_id), { ...task, course_id: courseId }, initial)
      if (teacher && statuses?.[task.task_id]) client.setQueryData(taskKeys.statuses(task.task_id), statuses[task.task_id], initial)
      const lab = labs?.[task.task_id]
      if (lab?.details) client.setQueryData(taskKeys.lab(task.task_id), lab.details, initial)
      if (lab?.attempts) client.setQueryData(taskKeys.labAttempts(task.task_id), lab.attempts, initial)
    }
  }
}
