import { computed, ref } from 'vue'
import { useOnline } from '@vueuse/core'
import { ApiError } from './unwrap'

export const serverUnavailable = ref(false)
export const connectionCheck = ref(0)

export function requestConnectionCheck() {
  connectionCheck.value++
}

export function useOfflineStatus() {
  const online = useOnline()
  return computed(() => !online.value || serverUnavailable.value)
}

export function isServerUnavailable(status: number) {
  return status === 408 || status >= 500
}

export function isTransportError(error: unknown) {
  return error instanceof TypeError ||
    (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) ||
    (error instanceof ApiError && error.status === 408)
}

export function isConnectionError(error: unknown) {
  return isTransportError(error) || error instanceof SyntaxError ||
    (error instanceof ApiError && (error.status === 429 || isServerUnavailable(error.status ?? 0)))
}
