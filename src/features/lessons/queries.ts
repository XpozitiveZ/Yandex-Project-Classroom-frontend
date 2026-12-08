import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, type Ref } from 'vue'
import { apiClient } from '@/shared/api'
import { refreshQueriesAfter, useSessionMutation } from '@/shared/api/queries'
import { ApiError, unwrap } from '@/shared/api/unwrap'
import { getLessons } from '@/shared/api/course-data'
import { mergeById, updateSavedCourse, withOffline } from '@/shared/offline/courses'
import { taskKeys } from '@/features/tasks/queries'
import type { components } from '@/shared/api/types.gen'

export type Lesson = components['schemas']['Lesson']

export const lessonKeys = {
  list: (courseId: string) => ['lessons', 'list', courseId] as const,
  detail: (id: string) => ['lessons', 'detail', id] as const,
}

export const useLessonsQuery = (courseId: Ref<string>) =>
  useQuery({
    queryKey: computed(() => lessonKeys.list(courseId.value)),
    enabled: () => !!courseId.value,
    queryFn: ({ queryKey: [, , course_id], signal }) => withOffline<Lesson[]>(
      () => getLessons(course_id, signal),
      snapshots => snapshots.find(item => item.course.course_id === course_id)?.lessons,
      { signal, remember: (lessons, user) => updateSavedCourse(course_id, snapshot => {
        snapshot.lessons = lessons
        const ids = new Set(lessons.map(lesson => lesson.lesson_id))
        snapshot.tasks = snapshot.tasks.filter(task => ids.has(task.lesson_id))
      }, user) },
    ),
  })

export const useLessonQuery = (id: Ref<string>) =>
  useQuery({
    queryKey: computed(() => lessonKeys.detail(id.value)),
    enabled: () => !!id.value,
    queryFn: ({ queryKey: [, , lesson_id], signal }) => withOffline(async () => {
      const lesson = unwrap(await apiClient.GET('/lessons/lesson', { params: { query: { lesson_id } }, signal })).lesson
      if (!lesson) throw new ApiError('Сервер не вернул урок', 502)
      return lesson
    }, snapshots => snapshots.flatMap(item => item.lessons.map(lesson => ({ ...lesson, course_id: item.course.course_id })))
      .find(lesson => lesson.lesson_id === lesson_id), {
      signal,
      remember: (lesson, user) => updateSavedCourse(lesson.course_id ?? '', snapshot => {
        snapshot.lessons = mergeById(snapshot.lessons, lesson, 'lesson_id')
      }, user),
    }),
  })

// Бэкенд при создании принимает content, а при чтении и обновлении использует description.
export const useCreateLessonMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async (body: { course_id: string; title: string; content: string }) =>
      unwrap(await apiClient.POST('/lessons/create', { body })),
    onSuccess: ({ lesson_id }, { course_id, title, content }) => {
      const persist = lesson_id ? () => updateSavedCourse(course_id, snapshot => {
        snapshot.lessons = mergeById(snapshot.lessons, { course_id, lesson_id, title, description: content }, 'lesson_id')
      }) : undefined
      return refreshQueriesAfter(qc, persist, { queryKey: lessonKeys.list(course_id) })
    },
  })
}

export const useUpdateLessonMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async ({ courseId: _courseId, ...body }: {
      courseId: string; lesson_id: string; title: string; description: string
    }) => unwrap(await apiClient.PUT('/lessons/lesson/update', { body })),
    onSuccess: ({ lesson }, { courseId, ...changes }) => {
      const persist = () => updateSavedCourse(courseId, snapshot => {
        snapshot.lessons = mergeById(snapshot.lessons, { ...changes, ...lesson, course_id: courseId }, 'lesson_id')
      })
      return refreshQueriesAfter(qc, persist, { queryKey: lessonKeys.list(courseId) }, { queryKey: lessonKeys.detail(changes.lesson_id) })
    },
  })
}

export const useDeleteLessonMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async ({ lessonId }: { lessonId: string; courseId: string }) =>
      unwrap(await apiClient.DELETE('/lessons/lesson/delete', { body: { lesson_id: lessonId } })),
    onSuccess: (_, { lessonId, courseId }) => {
      qc.removeQueries({ queryKey: lessonKeys.detail(lessonId) })
      qc.removeQueries({
        predicate: ({ queryKey, state }) => queryKey[0] === 'tasks' &&
          (state.data as { lesson_id?: string } | undefined)?.lesson_id === lessonId,
      })
      const persist = () => updateSavedCourse(courseId, snapshot => {
        snapshot.lessons = snapshot.lessons.filter(lesson => lesson.lesson_id !== lessonId)
        for (const task of snapshot.tasks) {
          if (task.lesson_id === lessonId) {
            if (snapshot.statuses) delete snapshot.statuses[task.task_id]
            if (snapshot.labs) delete snapshot.labs[task.task_id]
          }
        }
        snapshot.tasks = snapshot.tasks.filter(task => task.lesson_id !== lessonId)
      })
      return refreshQueriesAfter(qc, persist, { queryKey: lessonKeys.list(courseId) }, { queryKey: [...taskKeys.lists, courseId] })
    },
  })
}
