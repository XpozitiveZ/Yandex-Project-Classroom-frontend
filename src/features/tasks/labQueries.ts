import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, type Ref } from 'vue'
import { apiClient } from '@/shared/api'
import { getLabAttempts, getLabDetails } from '@/shared/api/course-data'
import { refreshQueries, refreshQueriesAfter, useSessionMutation } from '@/shared/api/queries'
import { ApiError, unwrap } from '@/shared/api/unwrap'
import { updateSavedCourse, withOffline } from '@/shared/offline/courses'
import type { components } from '@/shared/api/types.gen'
import { hasActiveAttempt, type LabAttempt, type LabDetails } from './labModel'
import { taskKeys } from './queries'

function saveLab(courseId: string, taskId: string, data: { details?: LabDetails; attempts?: LabAttempt[] }, user?: string) {
  return updateSavedCourse(courseId, snapshot => {
    if (!snapshot.tasks.some(task => task.task_id === taskId)) return
    snapshot.labs = { ...snapshot.labs, [taskId]: { ...snapshot.labs?.[taskId], ...data } }
  }, user)
}

export const useLabTemplatesQuery = (enabled: Ref<boolean>) => useQuery({
  queryKey: ['tasks', 'lab-templates'],
  enabled,
  queryFn: async ({ signal }) => unwrap(await apiClient.GET('/tasks/lab/templates', { signal })).templates ?? [],
})

export const useLabDetailsQuery = (taskId: Ref<string>, courseId: Ref<string>, offline: Ref<boolean>) => useQuery({
  queryKey: computed(() => taskKeys.lab(taskId.value)),
  enabled: () => !!taskId.value && !!courseId.value,
  staleTime: 0,
  refetchInterval: computed(() => {
    if (offline.value) return false
    return ({ state }: { state: { data?: LabDetails } }) => {
      const status = state.data?.provisioning_status
      return status === 'ready' || status === 'error' ? 10_000 : 2500
    }
  }),
  queryFn: ({ queryKey: [, , id], signal }) => {
    const course = courseId.value
    return withOffline(
      () => getLabDetails(id, signal),
      snapshots => snapshots.find(snapshot => snapshot.course.course_id === course)?.labs?.[id]?.details,
      { signal, remember: (details, user) => saveLab(course, id, { details }, user) },
    )
  },
})

export const useLabAttemptsQuery = (taskId: Ref<string>, courseId: Ref<string>, teacher: Ref<boolean>, offline: Ref<boolean>) => useQuery({
  queryKey: computed(() => taskKeys.labAttempts(taskId.value)),
  enabled: () => !!taskId.value && !!courseId.value,
  staleTime: 0,
  refetchInterval: computed(() => {
    if (offline.value) return false
    const idleInterval = teacher.value ? 10_000 : false
    return ({ state }: { state: { data?: LabAttempt[] } }) => hasActiveAttempt(state.data) ? 2500 : idleInterval
  }),
  queryFn: ({ queryKey: [, , id], signal }) => {
    const course = courseId.value
    return withOffline(
      () => getLabAttempts(id, signal),
      snapshots => snapshots.find(snapshot => snapshot.course.course_id === course)?.labs?.[id]?.attempts,
      { signal, remember: (attempts, user) => saveLab(course, id, { attempts }, user) },
    )
  },
})

export const useSubmitLabMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async ({ courseId: _courseId, ...body }: components['schemas']['SubmitLabRequest'] & { courseId: string }) =>
      unwrap(await apiClient.POST('/tasks/lab/submit', { body })),
    onSuccess: (attempt, { task_id, courseId }) => {
      const key = taskKeys.labAttempts(task_id)
      return refreshQueriesAfter(qc, async () => {
        const previous = qc.getQueryData<LabAttempt[]>(key) ?? []
        const attempts = [attempt, ...previous.filter(item => item.attempt_id !== attempt.attempt_id)]
        qc.setQueryData(key, attempts)
        await saveLab(courseId, task_id, { attempts })
      }, { queryKey: key })
    },
    onError: (error, { task_id }) => {
      if (error instanceof ApiError && error.status === 409) {
        return refreshQueries(qc, { queryKey: taskKeys.labAttempts(task_id) }, { queryKey: taskKeys.lab(task_id) })
      }
    },
  })
}

export const useResetLabMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async ({ task_id }: { task_id: string; courseId: string }) =>
      unwrap(await apiClient.POST('/tasks/lab/checkpoint/reset', { body: { task_id } })),
    onSuccess: ({ checkpoint_version, provisioning_status }, { task_id, courseId }) => {
      const key = taskKeys.lab(task_id)
      return refreshQueriesAfter(qc, async () => {
        const previous = qc.getQueryData<LabDetails>(key)
        if (previous && checkpoint_version !== undefined) {
          const details = {
            ...previous,
            checkpoint_version,
            provisioning_status,
            provisioning_stage: undefined,
            provisioning_reason: undefined,
            provisioning_message: undefined,
          }
          qc.setQueryData(key, details)
          await saveLab(courseId, task_id, { details })
        }
      }, { queryKey: key })
    },
  })
}
