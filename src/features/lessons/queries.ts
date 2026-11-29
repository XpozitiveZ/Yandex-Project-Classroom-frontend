import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, type Ref } from 'vue'
import { apiClient } from '@/shared/api'
import { unwrap } from '@/shared/api/unwrap'
import { withOffline } from '@/shared/offline/courses'
import type { components } from '@/shared/api/types.gen'

export type Lesson = components['schemas']['Lesson']

export const lessonKeys = {
  list: (courseId: string) => ['lessons', 'list', courseId] as const,
  detail: (id: string) => ['lessons', id] as const,
}

export const useLessonsQuery = (courseId: Ref<string>) =>
  useQuery({
    queryKey: computed(() => lessonKeys.list(courseId.value)),
    networkMode: 'always',
    queryFn: () => {
      const course_id = courseId.value
      return withOffline(async () => unwrap(await apiClient.GET('/lessons/lessons', { params: { query: { course_id } } })).lessons ?? [],
        snapshots => snapshots.find(item => item.course.course_id === course_id)?.lessons)
    },
  })

export const useLessonQuery = (id: Ref<string>) =>
  useQuery({
    queryKey: computed(() => lessonKeys.detail(id.value)),
    networkMode: 'always',
    queryFn: () => {
      const lesson_id = id.value
      return withOffline(async () => {
        const lesson = unwrap(await apiClient.GET('/lessons/lesson', { params: { query: { lesson_id } } })).lesson
        if (!lesson) throw new Error('Сервер не вернул урок')
        return lesson
      }, snapshots => snapshots.flatMap(item => item.lessons).find(item => item.lesson_id === lesson_id))
    },
  })

// Внимание: бэкенд при создании принимает `content`, а при чтении/обновлении использует `description`.
export const useCreateLessonMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: { course_id: string; title: string; content: string }) =>
      unwrap(await apiClient.POST('/lessons/create', { body })),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: lessonKeys.list(v.course_id) }),
  })
}

export const useUpdateLessonMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: { lesson_id: string; title?: string; description?: string }) =>
      unwrap(await apiClient.PUT('/lessons/lesson/update', { body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lessons'] }),
  })
}

export const useDeleteLessonMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (lesson_id: string) =>
      unwrap(await apiClient.DELETE('/lessons/lesson/delete', { body: { lesson_id } })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lessons'] })
      qc.invalidateQueries({ queryKey: ['tasks'] })
    },
  })
}
