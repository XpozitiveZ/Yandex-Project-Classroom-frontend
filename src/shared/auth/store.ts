import { defineStore } from 'pinia'
import { shallowRef, computed } from 'vue'
import { saveSession, clearSession } from './session'

export interface User {
  user_id: string
  email: string
  first_name: string
  last_name: string
  is_superuser: boolean
  role?: string
}

interface Session {
  accessToken: string
  refreshToken: string
  user: User
}

export const useAuthStore = defineStore('auth', () => {
  const state = shallowRef<{ id: number; session: Session | null }>({ id: 0, session: null })
  const sessionId = computed(() => state.value.id)
  const accessToken = computed(() => state.value.session?.accessToken ?? null)
  const refreshToken = computed(() => state.value.session?.refreshToken ?? null)
  const user = computed(() => state.value.session?.user ?? null)
  const isAuthenticated = computed(() => state.value.session !== null)

  function setSession(session: Session, id: number) {
    saveSession(session.accessToken, session.refreshToken, session.user)
    state.value = { id, session }
  }

  function setTokens(accessToken: string, refreshToken: string, user: User) {
    setSession({ accessToken, refreshToken, user }, sessionId.value + 1)
  }

  function refreshAccessToken(accessToken: string) {
    const session = state.value.session
    if (session) setSession({ ...session, accessToken }, sessionId.value)
  }

  function updateUser(profile: Partial<User>) {
    const session = state.value.session
    if (session) setSession({ ...session, user: { ...session.user, ...profile } }, sessionId.value)
  }

  function clearTokens() {
    if (!state.value.session) return
    clearSession()
    state.value = { id: sessionId.value + 1, session: null }
  }

  return {
    state,
    sessionId,
    accessToken,
    refreshToken,
    user,
    isAuthenticated,
    setTokens,
    refreshAccessToken,
    updateUser,
    clearTokens,
  }
})
