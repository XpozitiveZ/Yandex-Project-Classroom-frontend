import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, type Ref } from 'vue'
import { apiClient } from '@/shared/api'
import { unwrap } from '@/shared/api/unwrap'
import { withOffline } from '@/shared/offline/courses'
import type { components } from '@/shared/api/types.gen'

export type Course = components['schemas']['Course']
export type PublicCourse = components['schemas']['PublicCourse']
export type CourseStudent = components['schemas']['CourseStudent']

export const courseKeys = {
  all: ['courses'] as const,
  detail: (id: string) => ['courses', id] as const,
  students: (id: string) => ['courses', id, 'students'] as const,
  public: (q: string, page: number) => ['courses', 'public', q, page] as const,
}

export const useCoursesQuery = () =>
  useQuery({
    queryKey: courseKeys.all,
    networkMode: 'always',
    queryFn: () => withOffline(async () => unwrap(await apiClient.GET('/courses/courses')).courses ?? [],
      snapshots => snapshots.map(item => item.course)),
  })

export const useCourseQuery = (id: Ref<string>) =>
  useQuery({
    queryKey: computed(() => courseKeys.detail(id.value)),
    enabled: computed(() => !!id.value),
    networkMode: 'always',
    queryFn: () => {
      const courseId = id.value
      return withOffline(async () => {
        const course = unwrap(await apiClient.GET('/courses/course', { params: { query: { course_id: courseId } } })).course
        if (!course) throw new Error('Сервер не вернул данные курса')
        return course
      }, snapshots => snapshots.find(item => item.course.course_id === courseId)?.course)
    },
  })

export const useCourseStudentsQuery = (id: Ref<string>, enabled: Ref<boolean>) =>
  useQuery({
    queryKey: computed(() => courseKeys.students(id.value)),
    enabled,
    queryFn: async () =>
      unwrap(
        await apiClient.GET('/courses/course/students', {
          params: { query: { course_id: id.value, index: 0, limit: 100 } },
        }),
      ),
  })

export const usePublicCoursesQuery = (q: Ref<string>, page: Ref<number>, pageSize = 12) =>
  useQuery({
    queryKey: computed(() => courseKeys.public(q.value, page.value)),
    queryFn: async () =>
      unwrap(
        await apiClient.GET('/courses/public', {
          params: { query: { index: page.value, limit: pageSize, q: q.value || undefined } },
        }),
      ),
  })

type CourseForm = { title: string; description: string; public?: boolean; visibility?: boolean }

export const useCreateCourseMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: CourseForm) => unwrap(await apiClient.POST('/courses/create', { body })).course,
    onSuccess: () => qc.invalidateQueries({ queryKey: courseKeys.all }),
  })
}

export const useUpdateCourseMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: Partial<CourseForm> & { course_id: string }) =>
      unwrap(await apiClient.PUT('/courses/course/update', { body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: courseKeys.all }),
  })
}

export const useDeleteCourseMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (course_id: string) =>
      unwrap(await apiClient.DELETE('/courses/course/delete', { body: { course_id } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: courseKeys.all }),
  })
}

export const useJoinByCodeMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (code: string) => unwrap(await apiClient.POST('/courses/join', { body: { code } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: courseKeys.all }),
  })
}

export const useJoinPublicMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (course_id: string) =>
      unwrap(await apiClient.POST('/courses/course/join-public', { body: { course_id } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: courseKeys.all }),
  })
}

export const useLeaveCourseMutation = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (course_id: string) =>
      unwrap(await apiClient.POST('/courses/course/leave', { body: { course_id } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: courseKeys.all }),
  })
}

export const useEnrollMutation = (courseId: Ref<string>) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (email: string) =>
      unwrap(await apiClient.POST('/courses/course/enroll', { body: { course_id: courseId.value, email } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: courseKeys.students(courseId.value) }),
  })
}

export const useExpelMutation = (courseId: Ref<string>) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (user_id: string) =>
      unwrap(await apiClient.POST('/courses/course/expel', { body: { course_id: courseId.value, user_id } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: courseKeys.students(courseId.value) }),
  })
}

export const useCreateInviteMutation = () =>
  useMutation({
    mutationFn: async (body: { course_id: string; max_uses?: number }) =>
      unwrap(await apiClient.POST('/courses/course/invite', { body })).code,
  })
