import type { Router } from 'vue-router'
import { apiClient } from './client'
import { useAuthStore } from '@/shared/auth/store'

const publicAuthPaths = new Set(['/auth/login', '/auth/register', '/auth/refresh'])

export function setupApiInterceptors(router: Router) {
  const authStore = useAuthStore()
  const copies = new WeakMap<Request, { copy: Request; token: string; refreshToken: string | null }>()
  let refreshing: { token: string; promise: Promise<string | undefined> } | undefined

  function expireSession() {
    authStore.clearTokens()
    const current = router.currentRoute.value
    if (!current.meta.requiresGuest) {
      void router.replace({ name: 'login', query: { redirect: current.fullPath } })
    }
  }

  function refresh(token: string) {
    if (refreshing?.token === token) return refreshing.promise
    const refreshToken = authStore.refreshToken
    const userId = authStore.user?.user_id
    const stillCurrent = () => authStore.refreshToken === refreshToken && authStore.user?.user_id === userId
    const promise = (async () => {
      if (!refreshToken || !userId) return
      const result = await apiClient.POST('/auth/refresh', { body: { refresh_token: refreshToken } })
      if (!stillCurrent() || authStore.accessToken !== token) return
      if (result.response.status === 401) {
        expireSession()
        return
      }
      if (!result.data?.access_token) throw new Error('Не удалось обновить сессию. Повторите попытку позже.')
      const user = authStore.user
      if (!user) return
      authStore.setTokens(result.data.access_token, refreshToken, user)
      return result.data.access_token
    })().finally(() => { if (refreshing?.promise === promise) refreshing = undefined })
    refreshing = { token, promise }
    return promise
  }

  apiClient.use({
    onRequest(request) {
      if (!publicAuthPaths.has(request.schemaPath) && authStore.accessToken) {
        request.headers.set('Authorization', `Bearer ${authStore.accessToken}`)
        copies.set(request, { copy: request.clone(), token: authStore.accessToken, refreshToken: authStore.refreshToken })
      }
      return request
    },
    async onResponse(response, options, request) {
      const original = copies.get(request)
      copies.delete(request)
      if (response.status !== 401 || !original || !original.refreshToken) return response
      if (authStore.refreshToken !== original.refreshToken) return response
      const current = authStore.accessToken
      const refreshed = current === original.token ? await refresh(original.token) : current
      if (!refreshed || authStore.accessToken !== refreshed || authStore.refreshToken !== original.refreshToken) return response
      original.copy.headers.set('Authorization', `Bearer ${refreshed}`)
      const retry = await options.fetch(original.copy)
      if (retry.status === 401 && authStore.accessToken === refreshed) expireSession()
      return retry
    },
  })
}
