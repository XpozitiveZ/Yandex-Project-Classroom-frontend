import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, type Ref } from 'vue'
import { apiClient } from '@/shared/api'
import { getCourseTasks, getStudentStatuses } from '@/shared/api/course-data'
import { refreshQueries, refreshQueriesAfter, useSessionMutation } from '@/shared/api/queries'
import { ApiError, unwrap } from '@/shared/api/unwrap'
import { useAuthStore } from '@/shared/auth/store'
import { mergeById, offlineUser, overlayCompletion, queueCompletion, syncCompletion, updateSavedCourse, withOffline } from '@/shared/offline/courses'
import type { components } from '@/shared/api/types.gen'
import type { QueryFilters } from '@tanstack/vue-query'
import { isCheckboxTask, type TaskListItem, type TextSubmission } from './model'
import { defaultLabTimeout } from './labModel'

type Schemas = components['schemas']
export type TaskStatus = Schemas['TaskStatus'] & TextSubmission

export const taskKeys = {
  lists: ['tasks', 'list'] as const,
  list: (courseId: string, lessonId: string | undefined, teacher: boolean) =>
    ['tasks', 'list', courseId, lessonId ?? '', teacher] as const,
  detail: (id: string) => ['tasks', 'detail', id] as const,
  statuses: (id: string) => ['tasks', 'detail', id, 'statuses'] as const,
  lab: (id: string) => ['tasks', 'detail', id, 'lab'] as const,
  labAttempts: (id: string) => ['tasks', 'detail', id, 'lab-attempts'] as const,
}

export const studentTaskLists = {
  queryKey: taskKeys.lists,
  predicate: ({ queryKey }) => queryKey[4] === false,
} satisfies QueryFilters

/** Учитель получает Task[], студент — StudentTask[] (с completed). */
export const useTasksQuery = (
  courseId: Ref<string>,
  lessonId: Ref<string | undefined>,
  isTeacher: Ref<boolean>,
  enabled: Ref<boolean>,
) =>
  useQuery({
    queryKey: computed(() => taskKeys.list(courseId.value, lessonId.value, isTeacher.value)),
    enabled: () => !!courseId.value && enabled.value,
    staleTime: 0,
    queryFn: async ({ queryKey: [, , course_id, lessonId, teacher], signal }) => {
      const user = offlineUser()
      const tasks = await withOffline<TaskListItem[]>(
        () => getCourseTasks(course_id, lessonId || undefined, teacher, signal),
        snapshots => snapshots.find(item => item.course.course_id === course_id)?.tasks
          .filter(task => !lessonId || task.lesson_id === lessonId),
        { signal, remember: (tasks, user) => updateSavedCourse(course_id, snapshot => {
          snapshot.tasks = lessonId ? [...snapshot.tasks.filter(task => task.lesson_id !== lessonId), ...tasks] : tasks
        }, user) },
      )
      return teacher ? tasks : overlayCompletion(user, tasks)
    },
  })

export const useTaskQuery = (id: Ref<string>) =>
  useQuery({
    queryKey: computed(() => taskKeys.detail(id.value)),
    enabled: () => !!id.value,
    queryFn: ({ queryKey: [, , task_id], signal }) => withOffline<TaskListItem>(async () => {
      const task = unwrap(await apiClient.GET('/tasks/task', { params: { query: { task_id } }, signal })).task
      if (!task) throw new ApiError('Сервер не вернул задание', 502)
      return task
    }, snapshots => snapshots.flatMap(item => item.tasks.map(task => ({ ...task, course_id: item.course.course_id })))
      .find(task => task.task_id === task_id), {
      signal,
      remember: (task, user) => updateSavedCourse(task.course_id ?? '', snapshot => {
        snapshot.tasks = mergeById(snapshot.tasks, task, 'task_id')
      }, user),
    }),
  })

export const useStudentStatusesQuery = (id: Ref<string>, courseId: Ref<string>, enabled: Ref<boolean>) =>
  useQuery({
    queryKey: computed(() => taskKeys.statuses(id.value)),
    enabled: () => !!id.value && enabled.value,
    staleTime: 0,
    queryFn: ({ queryKey: [, , task_id], signal }) => {
      const course_id = courseId.value
      return withOffline<TaskStatus[]>(
        () => getStudentStatuses(task_id, signal),
        snapshots => snapshots.find(item => item.course.course_id === course_id)?.statuses?.[task_id],
        { signal, remember: (statuses, user) => updateSavedCourse(course_id, snapshot => {
          snapshot.statuses = { ...snapshot.statuses, [task_id]: statuses }
        }, user) },
      )
    },
  })

export const useCreateTaskMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async (body: Schemas['CreateTaskRequest']) =>
      unwrap(await apiClient.POST('/tasks/create', { body })),
    onSuccess: ({ task_id }, { lab, ...task }) => {
      const persist = () => updateSavedCourse(task.course_id, snapshot => {
        snapshot.tasks = mergeById(snapshot.tasks, { ...task, task_id, task_type: task.task_type ?? 'checkbox' }, 'task_id')
        if (task.task_type === 'lab' && lab && task.max_score !== undefined) {
          snapshot.labs = { ...snapshot.labs, [task_id]: { details: {
            ...lab,
            network: lab.network ?? 'isolated',
            timeout_seconds: lab.timeout_seconds ?? defaultLabTimeout,
            max_score: task.max_score,
            checkpoint_version: 1,
            provisioning_status: 'not_prepared',
          }, attempts: [] } }
        }
        if (snapshot.students && snapshot.statuses) {
          snapshot.statuses[task_id] = snapshot.students.flatMap(student => student.user_id
            ? [{ student_id: student.user_id, completed: false, max_score: task.max_score }] : [])
        }
      })
      return refreshQueriesAfter(qc, persist, { queryKey: [...taskKeys.lists, task.course_id] })
    },
  })
}

export const useUpdateTaskMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async ({ courseId: _courseId, ...body }: Schemas['UpdateTaskRequest'] & { courseId: string }) =>
      unwrap(await apiClient.PUT('/tasks/task/update', { body })),
    onSuccess: (_, { courseId, ...changes }) => {
      const persist = () => updateSavedCourse(courseId, snapshot => {
        snapshot.tasks = snapshot.tasks.map(task => task.task_id === changes.task_id ? { ...task, ...changes } : task)
        if (changes.max_score === undefined) return
        const statuses = snapshot.statuses?.[changes.task_id]
        if (snapshot.statuses && statuses) {
          snapshot.statuses[changes.task_id] = statuses.map(status => ({ ...status, max_score: changes.max_score }))
        }
        const details = snapshot.labs?.[changes.task_id]?.details
        if (details) details.max_score = changes.max_score
      })
      return refreshQueriesAfter(qc, persist,
        { queryKey: [...taskKeys.lists, courseId] }, { queryKey: taskKeys.detail(changes.task_id) })
    },
  })
}

export const useGradeTaskMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async ({ courseId: _courseId, ...body }: Schemas['GradeTaskRequest'] & { courseId: string }) =>
      unwrap(await apiClient.PATCH('/tasks/task/grade', { body })),
    onSuccess: (grade, { courseId, task_id }) => {
      const key = taskKeys.statuses(task_id)
      const applyGrade = (statuses: TaskStatus[]) => mergeById(statuses, grade, 'student_id')
      return refreshQueriesAfter(qc, async () => {
        qc.setQueryData<TaskStatus[]>(key, statuses => applyGrade(statuses ?? []))
        await updateSavedCourse(courseId, snapshot => {
          snapshot.statuses = { ...snapshot.statuses, [task_id]: applyGrade(snapshot.statuses?.[task_id] ?? []) }
        })
      }, { queryKey: key })
    },
  })
}

export const useDeleteTaskMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async ({ taskId, courseId: _courseId }: { taskId: string; courseId: string }) =>
      unwrap(await apiClient.DELETE('/tasks/task/delete', { body: { task_id: taskId } })),
    onSuccess: (_, { taskId, courseId }) => {
      qc.removeQueries({ queryKey: taskKeys.detail(taskId) })
      const persist = () => updateSavedCourse(courseId, snapshot => {
        snapshot.tasks = snapshot.tasks.filter(task => task.task_id !== taskId)
        if (snapshot.statuses) delete snapshot.statuses[taskId]
        if (snapshot.labs) delete snapshot.labs[taskId]
      })
      return refreshQueriesAfter(qc, persist, { queryKey: [...taskKeys.lists, courseId] })
    },
  })
}

export const useSubmitTaskMutation = () => {
  const qc = useQueryClient()
  const auth = useAuthStore()
  const lists = (courseId: string): QueryFilters => ({ ...studentTaskLists, queryKey: [...taskKeys.lists, courseId] })

  return useSessionMutation({
    mutationFn: async ({ courseId: _courseId, ...body }: Schemas['SubmitTaskRequest'] & { courseId: string }) =>
      unwrap(await apiClient.POST('/tasks/task/submit', { body })),
    onSuccess: async (submission, { courseId, task_id, answer_text }) => {
      const sessionId = auth.sessionId
      const filters = lists(courseId)
      const applySubmission = (tasks: TaskListItem[]) => tasks.map(task => task.task_id === task_id
        ? { ...task, ...submission, answer_text, completed: submission.submission_status === 'accepted' }
        : task)
      await qc.cancelQueries(filters)
      if (auth.sessionId !== sessionId) return
      await updateSavedCourse(courseId, snapshot => { snapshot.tasks = applySubmission(snapshot.tasks) })
      if (auth.sessionId !== sessionId) return
      qc.setQueriesData<TaskListItem[]>(filters, tasks => tasks && applySubmission(tasks))
      await qc.invalidateQueries({ ...filters, refetchType: 'none' })
    },
    onError: (error, { courseId }) => {
      if (error instanceof ApiError && error.status === 409) return refreshQueries(qc, lists(courseId))
    },
  })
}

export const useReviewTaskMutation = () => {
  const qc = useQueryClient()
  const reload = (taskId: string) => refreshQueries(qc, { queryKey: taskKeys.statuses(taskId) })
  return useSessionMutation({
    mutationFn: async ({ courseId: _courseId, ...body }: Schemas['ReviewTaskRequest'] & { courseId: string }) =>
      unwrap(await apiClient.PATCH('/tasks/task/review', { body })),
    onSuccess: (submission, { courseId, task_id, student_id }) => {
      const persist = () => updateSavedCourse(courseId, snapshot => {
        const statuses = snapshot.statuses?.[task_id]
        if (statuses && snapshot.statuses) snapshot.statuses[task_id] = statuses.map(status => status.student_id === student_id
          ? { ...status, ...submission, completed: submission.submission_status === 'accepted' }
          : status)
      })
      return refreshQueriesAfter(qc, persist, { queryKey: taskKeys.statuses(task_id) })
    },
    onError: (error, { task_id }) => {
      if (error instanceof ApiError && error.status === 409) return reload(task_id)
    },
  })
}

export const useChangeStatusMutation = () => {
  const qc = useQueryClient()
  const auth = useAuthStore()
  return useSessionMutation({
    mutationFn: async (body: Parameters<typeof queueCompletion>[0]) => {
      const sessionId = auth.sessionId
      await queueCompletion(body)
      if (auth.sessionId !== sessionId) return

      const filters: QueryFilters = {
        ...studentTaskLists,
        predicate: (query) => studentTaskLists.predicate(query) &&
          (query.state.data as TaskListItem[] | undefined)?.some(task => task.task_id === body.task_id) === true,
      }
      await qc.cancelQueries(filters)
      if (auth.sessionId !== sessionId) return
      qc.setQueriesData<TaskListItem[]>(filters, tasks => tasks?.map(task =>
        task.task_id === body.task_id && isCheckboxTask(task.task_type) ? { ...task, completed: body.completed } : task))
      void syncCompletion()
    },
  })
}
