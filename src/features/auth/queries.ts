import { apiClient } from '@/shared/api'
import { useAuthStore } from '@/shared/auth/store'
import { useQuery, useMutation } from '@tanstack/vue-query'

interface LoginPayload {
  email: string
  password: string
}

interface RegisterPayload {
  email: string
  password: string
  first_name: string
  last_name: string
}

export const useLoginMutation = () => {
  const authStore = useAuthStore()

  return useMutation({
    mutationFn: async (payload: LoginPayload) => {
      const { data, error } = await apiClient.POST('/auth/login', {
        body: payload,
      })

      if (error || !data?.user?.user_id || !data.access_token || !data.refresh_token) {
        throw new Error('Login failed or incomplete session')
      }
      return data
    },
    onSuccess: (data) => {
      if (data?.user && data?.access_token && data?.refresh_token) {
        authStore.setTokens(data.access_token, data.refresh_token, {
          user_id: data.user.user_id ?? '',
          email: data.user.email ?? '',
          first_name: data.user.first_name ?? '',
          last_name: data.user.last_name ?? '',
          is_superuser: data.user.is_superuser ?? false,
          role: (data.user as { role?: string }).role,
        })
      }
    },
  })
}

export const useRegisterMutation = () => {
  return useMutation({
    mutationFn: async (payload: RegisterPayload) => {
      const { data, error } = await apiClient.POST('/auth/register', {
        body: payload,
      })

      if (error) throw new Error('Register failed')
      return data
    },
  })
}

export const useCurrentUserQuery = () => {
  const authStore = useAuthStore()

  return useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      const { data, error } = await apiClient.GET('/auth/me')
      if (error) throw new Error('Failed to fetch user')
      return data
    },
    enabled: authStore.isAuthenticated,
    staleTime: 10 * 60 * 1000, // 10 мин
  })
}

export const useLogoutMutation = () => {
  const authStore = useAuthStore()

  return useMutation({
    mutationFn: async () => {
      const { error } = await apiClient.POST('/auth/logout', {
        body: { refresh_token: authStore.refreshToken || '' },
      })
      if (error) throw new Error('Logout failed')
    },
    onSuccess: () => {
      authStore.clearTokens()
    },
  })
}

export const useUpdateProfileMutation = () => {
  const authStore = useAuthStore()

  return useMutation({
    mutationFn: async (payload: { first_name?: string; last_name?: string }) => {
      const { data, error } = await apiClient.PATCH('/auth/me', {
        body: payload,
      })
      if (error) throw new Error('Failed to update profile')
      return data
    },
    onSuccess: (data) => {
      if (data && authStore.accessToken && authStore.refreshToken) {
        authStore.setTokens(authStore.accessToken, authStore.refreshToken, {
          user_id: data.user_id ?? authStore.user?.user_id ?? '',
          email: data.email ?? authStore.user?.email ?? '',
          first_name: data.first_name ?? '',
          last_name: data.last_name ?? '',
          is_superuser: data.is_superuser ?? false,
          role: data.role,
        })
      }
    },
  })
}
