import { apiClient } from '@/shared/api'
import { readRefreshedAccessToken } from '@/shared/api/refresh-access-token'
import type { components } from '@/shared/api/types.gen'
import { unwrap } from '@/shared/api/unwrap'
import { useAuthStore } from '@/shared/auth/store'
import { useQuery, useMutation, useQueryClient } from '@tanstack/vue-query'
import { onScopeDispose } from 'vue'
import { useRouter } from 'vue-router'

interface LoginPayload {
  email: string
  password: string
}

interface RegisterPayload extends LoginPayload {
  first_name: string
  last_name: string
}

export const useLoginMutation = () => {
  const authStore = useAuthStore()
  const controller = new AbortController()
  onScopeDispose(() => controller.abort())
  return useMutation({
    mutationFn: async (body: LoginPayload) => {
      const sessionId = authStore.sessionId
      const data = unwrap(await apiClient.POST('/auth/login', { body, signal: controller.signal }))
      controller.signal.throwIfAborted()
      if (authStore.sessionId !== sessionId) throw new DOMException('Сессия изменилась', 'AbortError')
      if (!data?.user?.user_id || !data.access_token || !data.refresh_token) {
        throw new Error('Сервер не вернул данные сессии')
      }

      authStore.setTokens(data.access_token, data.refresh_token, {
        user_id: data.user.user_id,
        email: data.user.email ?? '',
        first_name: data.user.first_name ?? '',
        last_name: data.user.last_name ?? '',
        is_superuser: data.user.is_superuser ?? false,
        role: (data.user as { role?: string }).role,
      })
    },
  })
}

export const useRegisterMutation = () => {
  const controller = new AbortController()
  onScopeDispose(() => controller.abort())
  return useMutation({
    mutationFn: async (body: RegisterPayload) => {
      const data = unwrap(await apiClient.POST('/auth/register', { body, signal: controller.signal }))
      controller.signal.throwIfAborted()
      return data
    },
  })
}

export const useCurrentUserQuery = () => {
  const authStore = useAuthStore()
  return useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async ({ signal }) => unwrap(await apiClient.GET('/auth/me', { signal })),
    enabled: () => authStore.isAuthenticated,
    staleTime: 10 * 60 * 1000,
  })
}

export const useLogout = () => {
  const authStore = useAuthStore()
  const router = useRouter()
  return () => {
    const { accessToken, refreshToken } = authStore
    if (!accessToken || !refreshToken) return

    authStore.clearTokens()
    void router.replace({ name: 'login' })
    void logoutSession(accessToken, refreshToken).catch(() => undefined)
  }
}

async function logoutSession(accessToken: string, refreshToken: string) {
  const logout = (access: string, refresh: string) => apiClient.POST('/auth/logout', {
    headers: { Authorization: `Bearer ${access}` },
    body: { refresh_token: refresh },
  })
  const result = await logout(accessToken, refreshToken)
  if (result.response.status !== 401) return

  const refreshed = unwrap(await apiClient.POST('/auth/refresh', {
    body: { refresh_token: refreshToken },
  }))
  await logout(readRefreshedAccessToken(refreshed), refreshToken)
}

export const useUpdateProfileMutation = () => {
  const authStore = useAuthStore()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (body: components['schemas']['UpdateMeRequest']) => {
      const { sessionId, user } = authStore
      const data = unwrap(await apiClient.PATCH('/auth/me', { body }))
      if (authStore.sessionId !== sessionId) throw new DOMException('Сессия изменилась', 'AbortError')
      if (!user || !data || (data.user_id && data.user_id !== user.user_id)) {
        throw new Error('Сервер не вернул данные профиля')
      }

      authStore.updateUser({
        email: data.email ?? user.email,
        first_name: data.first_name ?? user.first_name,
        last_name: data.last_name ?? user.last_name,
        is_superuser: data.is_superuser ?? user.is_superuser,
        role: data.role ?? user.role,
      })
      await queryClient.cancelQueries({ queryKey: ['auth', 'me'] })
      if (authStore.sessionId === sessionId) queryClient.setQueryData(['auth', 'me'], data)
    },
  })
}
