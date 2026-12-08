import type { Router } from 'vue-router'
import type { Middleware } from 'openapi-fetch'
import { apiClient } from './client'
import { useAuthStore } from '@/shared/auth/store'
import { ApiError, unwrap } from './unwrap'
import { readRefreshedAccessToken } from './refresh-access-token'

const unmanagedPaths = new Set(['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout', '/ping'])

export function setupApiInterceptors(router: Router) {
  const authStore = useAuthStore()
  const requests = new WeakMap<Request, { copy: Request; token: string; sessionId: number }>()
  let refreshing: { sessionId: number; token: string; promise: Promise<string | undefined> } | undefined

  function expireSession() {
    authStore.clearTokens()
    const current = router.currentRoute.value
    if (!current.meta.requiresGuest) {
      void router.replace({ name: 'login', query: { redirect: current.fullPath } })
    }
  }

  function checkSession(sessionId: number) {
    if (authStore.sessionId !== sessionId) throw new DOMException('Сессия изменилась', 'AbortError')
  }

  function refresh(sessionId: number, token: string) {
    if (refreshing?.sessionId === sessionId && refreshing.token === token) return refreshing.promise
    const refreshToken = authStore.refreshToken
    const promise = (async () => {
      if (!refreshToken) return
      const result = await apiClient.POST('/auth/refresh', { body: { refresh_token: refreshToken } })
      checkSession(sessionId)
      if (result.response.status === 401) {
        expireSession()
        return
      }
      const accessToken = readRefreshedAccessToken(unwrap(result))
      authStore.refreshAccessToken(accessToken)
      return accessToken
    })().finally(() => {
      if (refreshing?.promise === promise) refreshing = undefined
    })
    refreshing = { sessionId, token, promise }
    return promise
  }

  const middleware: Middleware = {
    onRequest(request) {
      if (unmanagedPaths.has(request.schemaPath)) return request
      const token = authStore.accessToken
      if (!token) throw new ApiError('Войдите в систему', 401)
      request.headers.set('Authorization', `Bearer ${token}`)
      requests.set(request, { copy: request.clone(), token, sessionId: authStore.sessionId })
      return request
    },
    async onResponse(response, options, request) {
      const original = requests.get(request)
      if (!original) return response
      requests.delete(request)
      checkSession(original.sessionId)
      request.signal.throwIfAborted()
      if (response.status !== 401) return response
      const current = authStore.accessToken
      const token = current === original.token ? await refresh(original.sessionId, original.token) : current
      if (!token) return response
      checkSession(original.sessionId)
      request.signal.throwIfAborted()
      original.copy.headers.set('Authorization', `Bearer ${token}`)
      const retry = await options.fetch(original.copy)
      checkSession(original.sessionId)
      request.signal.throwIfAborted()
      if (retry.status === 401 && authStore.accessToken === token) expireSession()
      return retry
    },
  }
  apiClient.use(middleware)
  return () => apiClient.eject(middleware)
}
