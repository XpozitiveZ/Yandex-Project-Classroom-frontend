import createClient from 'openapi-fetch'
import type { paths } from './types.gen'
import { isTransportError, isServerUnavailable, requestConnectionCheck } from './connection'
import { ApiError } from './unwrap'

const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '/api'

export const apiClient = createClient<paths>({
  baseUrl,
  async fetch(request) {
    const isProbe = new URL(request.url).pathname.endsWith('/ping')
    const timeout = AbortSignal.timeout(8_000)
    const signal = AbortSignal.any([request.signal, timeout])
    try {
      const response = await fetch(request, { signal })
      if (!isProbe && !request.signal.aborted && isServerUnavailable(response.status)) requestConnectionCheck()
      return response
    } catch (error) {
      if (request.signal.aborted) throw error
      if (!isProbe && isTransportError(error)) requestConnectionCheck()
      if (timeout.aborted) throw new ApiError('Сервер не ответил вовремя', 408)
      throw error
    }
  },
})
