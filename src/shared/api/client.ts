import createClient from 'openapi-fetch'
import type { paths } from './types.gen'

const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '/api'

export const apiClient = createClient<paths>({
  baseUrl,
})

// Перехватчик для добавления токена будет добавлен в Фазе 2
