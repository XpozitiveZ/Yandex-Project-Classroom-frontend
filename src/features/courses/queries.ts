import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, type Ref } from 'vue'
import { apiClient } from '@/shared/api'
import { getCourse, getCourseStudents } from '@/shared/api/course-data'
import { refreshQueries, refreshQueriesAfter, useSessionMutation } from '@/shared/api/queries'
import { unwrap } from '@/shared/api/unwrap'
import { useAuthStore } from '@/shared/auth/store'
import { forgetCourse, mergeById, offlineUser, updateSavedCourse, withOffline } from '@/shared/offline/courses'
import type { components } from '@/shared/api/types.gen'

export type Course = components['schemas']['Course']
export type PublicCourse = components['schemas']['PublicCourse']
export type CourseStudent = components['schemas']['CourseStudent']

export const courseKeys = {
  list: ['courses', 'list'] as const,
  details: ['courses', 'detail'] as const,
  detail: (id: string) => ['courses', 'detail', id] as const,
  students: (id: string) => ['courses', 'detail', id, 'students'] as const,
  catalog: ['courses', 'public'] as const,
  public: (q: string, page: number, pageSize: number) => ['courses', 'public', q, page, pageSize] as const,
}

export const useCoursesQuery = () =>
  useQuery({
    queryKey: courseKeys.list,
    queryFn: ({ signal }) => withOffline(
      async () => unwrap(await apiClient.GET('/courses/courses', { signal })).courses ?? [],
      snapshots => snapshots.map(item => item.course),
      {
        signal,
        remember: (courses, user) => Promise.all(courses.map(course => updateSavedCourse(course.course_id ?? '', snapshot => {
          snapshot.course = { ...snapshot.course, ...course }
        }, user))),
      },
    ),
  })

export const useCourseQuery = (id: Ref<string>) =>
  useQuery({
    queryKey: computed(() => courseKeys.detail(id.value)),
    enabled: () => !!id.value,
    queryFn: ({ queryKey: [, , course_id], signal }) => withOffline<Course>(
      () => getCourse(course_id, signal),
      snapshots => snapshots.find(item => item.course.course_id === course_id)?.course,
      { signal, remember: (course, user) => updateSavedCourse(course_id, snapshot => { snapshot.course = course }, user) },
    ),
  })

export const useCourseStudentsQuery = (id: Ref<string>, enabled: Ref<boolean>) =>
  useQuery({
    queryKey: computed(() => courseKeys.students(id.value)),
    enabled: () => !!id.value && enabled.value,
    queryFn: ({ queryKey: [, , course_id], signal }) => withOffline(
      () => getCourseStudents(course_id, signal),
      snapshots => snapshots.find(item => item.course.course_id === course_id)?.students,
      { signal, remember: (students, user) => updateSavedCourse(course_id, snapshot => { snapshot.students = students }, user) },
    ),
  })

export const usePublicCoursesQuery = (q: Ref<string>, page: Ref<number>, pageSize: number, enabled: Ref<boolean>) =>
  useQuery({
    queryKey: computed(() => courseKeys.public(q.value, page.value, pageSize)),
    enabled,
    queryFn: async ({ queryKey: [, , q, index, limit], signal }) =>
      unwrap(await apiClient.GET('/courses/public', {
        params: { query: { index, limit, q: q || undefined } },
        signal,
      })),
  })

type CourseForm = { title: string; description: string; public?: boolean; visibility?: boolean }
const courseLists = [{ queryKey: courseKeys.list }, { queryKey: courseKeys.catalog }]

export const useCreateCourseMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async (body: CourseForm) => unwrap(await apiClient.POST('/courses/create', { body })).course,
    onSuccess: () => refreshQueries(qc, ...courseLists),
  })
}

export const useUpdateCourseMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async (body: Partial<CourseForm> & { course_id: string }) =>
      unwrap(await apiClient.PUT('/courses/course/update', { body })),
    onSuccess: ({ course }, changes) => {
      const { course_id } = changes
      const persist = () => updateSavedCourse(course_id, snapshot => {
        snapshot.course = { ...snapshot.course, ...changes, ...course }
      })
      return refreshQueriesAfter(qc, persist, ...courseLists, { queryKey: courseKeys.detail(course_id), exact: true })
    },
  })
}

function useCourseRemoval() {
  const qc = useQueryClient()
  const user = offlineUser()
  const auth = useAuthStore()
  const sessionId = auth.sessionId
  return async (_: unknown, courseId: string) => {
    qc.removeQueries({ queryKey: courseKeys.detail(courseId) })
    qc.removeQueries({
      predicate: ({ queryKey, state }) => {
        if (queryKey[0] !== 'lessons' && queryKey[0] !== 'tasks') return false
        if (queryKey[1] === 'list') return queryKey[2] === courseId
        return (state.data as { course_id?: string } | undefined)?.course_id === courseId
      },
    })
    await Promise.all([
      qc.cancelQueries({ queryKey: courseKeys.list }),
      forgetCourse(user, courseId).catch(() => undefined),
    ])
    if (auth.sessionId !== sessionId) return
    qc.setQueryData<Course[]>(courseKeys.list, courses => courses?.filter(course => course.course_id !== courseId))
    await refreshQueries(qc, ...courseLists)
  }
}

export const useDeleteCourseMutation = () => {
  const onSuccess = useCourseRemoval()
  return useSessionMutation({
    mutationFn: async (course_id: string) =>
      unwrap(await apiClient.DELETE('/courses/course/delete', { body: { course_id } })),
    onSuccess,
  })
}

export const useJoinByCodeMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async (code: string) => unwrap(await apiClient.POST('/courses/join', { body: { code } })),
    onSuccess: (result) => {
      const id = result.enrollment?.course_id
      return refreshQueries(qc, ...courseLists, { queryKey: id ? courseKeys.detail(id) : courseKeys.details })
    },
  })
}

export const useJoinPublicMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async (course_id: string) =>
      unwrap(await apiClient.POST('/courses/course/join-public', { body: { course_id } })),
    onSuccess: (_, course_id) => refreshQueries(qc, ...courseLists, { queryKey: courseKeys.detail(course_id) }),
  })
}

export const useLeaveCourseMutation = () => {
  const onSuccess = useCourseRemoval()
  return useSessionMutation({
    mutationFn: async (course_id: string) =>
      unwrap(await apiClient.POST('/courses/course/leave', { body: { course_id } })),
    onSuccess,
  })
}

export const useEnrollMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async (body: { course_id: string; email: string }) =>
      unwrap(await apiClient.POST('/courses/course/enroll', { body })),
    onSuccess: ({ enrollment }, { course_id, email }) => {
      const student_id = enrollment?.student_id
      const persist = student_id ? () => updateSavedCourse(course_id, snapshot => {
        if (snapshot.students) snapshot.students = mergeById(snapshot.students, { user_id: student_id, email }, 'user_id')
        const statuses = snapshot.statuses
        if (statuses) for (const [id, rows] of Object.entries(statuses)) {
          if (!rows.some(row => row.student_id === student_id)) statuses[id] = [...rows, { student_id, completed: false }]
        }
      }) : undefined
      return refreshQueriesAfter(qc, persist, { queryKey: courseKeys.students(course_id) })
    },
  })
}

export const useExpelMutation = () => {
  const qc = useQueryClient()
  return useSessionMutation({
    mutationFn: async (body: { course_id: string; user_id: string }) =>
      unwrap(await apiClient.POST('/courses/course/expel', { body })),
    onSuccess: (_, { course_id, user_id }) => {
      const persist = () => updateSavedCourse(course_id, snapshot => {
        snapshot.students = snapshot.students?.filter(student => student.user_id !== user_id)
        const statuses = snapshot.statuses
        if (statuses) for (const [id, rows] of Object.entries(statuses)) {
          statuses[id] = rows.filter(status => status.student_id !== user_id)
        }
      })
      return refreshQueriesAfter(qc, persist, { queryKey: courseKeys.students(course_id) })
    },
  })
}

export const useCreateInviteMutation = () =>
  useSessionMutation({
    mutationFn: async (body: { course_id: string; max_uses?: number }) =>
      unwrap(await apiClient.POST('/courses/course/invite', { body })).code,
  })
