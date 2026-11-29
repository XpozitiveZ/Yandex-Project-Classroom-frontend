import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { saveSession, clearSession } from './session'

export interface User {
  user_id: string
  email: string
  first_name: string
  last_name: string
  is_superuser: boolean
  role?: string
}

export const useAuthStore = defineStore('auth', () => {
  const accessToken = ref<string | null>(null)
  const refreshToken = ref<string | null>(null)
  const user = ref<User | null>(null)

  const isAuthenticated = computed(() => accessToken.value !== null)

  const setTokens = (access: string, refresh: string, userData: User) => {
    accessToken.value = access
    refreshToken.value = refresh
    user.value = userData
    saveSession(access, refresh, userData)
  }

  const clearTokens = () => {
    accessToken.value = null
    refreshToken.value = null
    user.value = null
    clearSession()
  }

  return {
    accessToken,
    refreshToken,
    user,
    isAuthenticated,
    setTokens,
    clearTokens,
  }
})
