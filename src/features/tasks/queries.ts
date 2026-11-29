import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, type Ref } from 'vue'
import { apiClient } from '@/shared/api'
import { unwrap } from '@/shared/api/unwrap'
import { offlineUser, overlayCompletion, queueCompletion, withOffline } from '@/shared/offline/courses'
import type { components } from '@/shared/api/types.gen'

export type Task = components['schemas']['Task']
export type StudentTask = components['schemas']['StudentTask']

export const taskKeys = {
  list: (courseId: string, lessonId: string | undefined, teacher: boolean) =>
    ['tasks', 'list', courseId, lessonId ?? '', teacher] as const,
  detail: (id: string) => ['tasks', id] as const,
  statuses: (id: string) => ['tasks', id, 'statuses'] as const,
}

/** Учитель получает Task[], студент — StudentTask[] (с completed). */
export const useTasksQuery = (
  courseId: Ref<string>,
  lessonId: Ref<string | undefined>,
  isTeacher: Ref<boolean>,
  enabled: Ref<boolean>,
) =>
  useQuery({
    queryKey: computed(() => taskKeys.list(courseId.value, lessonId.value, isTeacher.value)),
    enabled,
    networkMode: 'always',
    queryFn: async (): Promise<Array<Task & { completed?: boolean }>> => {
      const user = offlineUser()
      const teacher = isTeacher.value
      const query = { course_id: courseId.value, lesson_id: lessonId.value }
      const tasks = await withOffline(async () => {
        if (teacher) return unwrap(await apiClient.GET('/tasks/teacher-tasks', { params: { query } })).tasks ?? []
        return unwrap(await apiClient.GET('/tasks/student-tasks', { params: { query } })).tasks ?? []
      }, snapshots => snapshots.find(item => item.course.course_id === query.course_id)?.tasks
        .filter(task => !query.lesson_id || task.lesson_id === query.lesson_id))
      return teacher ? tasks : overlayCompletion(user, tasks)
    },
  })

export const useTaskQuery = (id: Ref<string>) =>
  useQuery({
    queryKey: computed(() => taskKeys.detail(id.value)),
    networkMode: 'always',
    queryFn: () => {
      const task_id = id.value
      return withOffline(async () => {
        const task = unwrap(await apiClient.GET('/tasks/task', { params: { query: { task_id } } })).task
        if (!task) throw new Error('Сервер не вернул задание')
        return task
      }, snapshots => snapshots.flatMap(item => item.tasks).find(task => task.task_id === task_id))
    },
  })

export const useStudentStatusesQuery = (id: Ref<string>, enabled: Ref<boolean>) =>
  useQuery({
    queryKey: computed(() => taskKeys.statuses(id.value)),
    enabled,
    queryFn: async () =>
      unwrap(await apiClient.GET('/tasks/student-statuses', { params: { query: { task_id: id.value } } })).statuses ??
      [],
  })

export const useCreateTaskMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: { course_id: string; lesson_id: string; title: string; description: string }) =>
      unwrap(await apiClient.POST('/tasks/create', { body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export const useUpdateTaskMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: { task_id: string; title?: string; description?: string }) =>
      unwrap(await apiClient.PUT('/tasks/task/update', { body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export const useDeleteTaskMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (task_id: string) =>
      unwrap(await apiClient.DELETE('/tasks/task/delete', { body: { task_id } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export const useChangeStatusMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    networkMode: 'always',
    mutationFn: queueCompletion,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
}
