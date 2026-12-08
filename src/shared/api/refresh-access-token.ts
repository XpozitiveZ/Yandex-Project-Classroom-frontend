import type { components } from './types.gen'
import { ApiError } from './unwrap'

export function readRefreshedAccessToken(
  response: components['schemas']['AuthRefreshResponse'] | null | undefined,
) {
  const accessToken = response?.access_token
  if (typeof accessToken !== 'string' || !accessToken.trim()) {
    throw new ApiError('Сервер не вернул новый токен доступа', 502)
  }

  return accessToken
}
