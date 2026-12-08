import { useMutation, type QueryClient, type QueryFilters } from '@tanstack/vue-query'
import { useAuthStore } from '@/shared/auth/store'

export function refreshQueries(client: QueryClient, ...filters: QueryFilters[]) {
  return refreshQueriesAfter(client, undefined, ...filters)
}

export async function refreshQueriesAfter(client: QueryClient, persist: (() => Promise<void>) | undefined, ...filters: QueryFilters[]) {
  const auth = useAuthStore()
  const sessionId = auth.sessionId
  // Invalidation can reuse an initial fetch that started before the write.
  await Promise.all(filters.map(filter => client.cancelQueries(filter)))
  if (auth.sessionId !== sessionId) return
  await persist?.()
  if (auth.sessionId !== sessionId) return
  await Promise.all(filters.map(filter => client.invalidateQueries(filter)))
}

export function useSessionMutation<Data, Variables>(options: {
  mutationFn: (variables: Variables) => Promise<Data>
  onSuccess?: (data: Data, variables: Variables) => void | Promise<void>
  onError?: (error: Error, variables: Variables) => void | Promise<void>
}) {
  const auth = useAuthStore()
  const sessionId = auth.sessionId
  function checkSession() {
    if (auth.sessionId !== sessionId) throw new DOMException('Сессия изменилась', 'AbortError')
  }

  return useMutation({
    mutationFn: async (variables: Variables) => {
      checkSession()
      return options.mutationFn(variables)
    },
    onSuccess: (data, variables) => {
      checkSession()
      return options.onSuccess?.(data, variables)
    },
    onError: (error, variables) => {
      if (auth.sessionId === sessionId) return options.onError?.(error, variables)
    },
  })
}
