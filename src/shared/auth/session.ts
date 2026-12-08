import { useAuthStore, type User } from '@/shared/auth/store'

const STORAGE_KEY = 'classroom_auth'

/**
 * Восстанавливает сессию из localStorage при загрузке приложения
 * Вызывается после установки Pinia, до первой навигации.
 */
export function restoreSession() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return

    const session = JSON.parse(stored)
    if (typeof session?.accessToken === 'string' && session.accessToken &&
        typeof session.refreshToken === 'string' && session.refreshToken &&
        typeof session.user?.user_id === 'string' && session.user.user_id) {
      useAuthStore().setTokens(session.accessToken, session.refreshToken, session.user)
    } else {
      clearSession()
    }
  } catch {
    clearSession()
  }
}

/**
 * Сохраняет сессию в localStorage
 */
export function saveSession(accessToken: string, refreshToken: string, user: User) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ accessToken, refreshToken, user })
    )
  } catch (error) {
    console.warn('Failed to save session:', error)
  }
}

/**
 * Очищает сессию из localStorage
 */
export function clearSession() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch (error) {
    console.warn('Failed to clear session:', error)
  }
}
