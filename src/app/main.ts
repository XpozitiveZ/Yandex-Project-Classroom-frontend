import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query'
import router from './router'
import { restoreSession } from '@/shared/auth/session'
import { setupApiInterceptors } from '@/shared/api/interceptors'
import App from './App.vue'
import './styles/global.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 60 * 60 * 1000,
      retry: (failureCount, error: unknown) => {
        const status = (error as { status?: number })?.status
        if (status && [401, 403, 404].includes(status)) return false
        return failureCount < 3
      },
      networkMode: 'offlineFirst',
    },
    mutations: {
      networkMode: 'offlineFirst',
    },
  },
})

const app = createApp(App)
app.use(createPinia())
restoreSession()
setupApiInterceptors(router)
app.use(VueQueryPlugin, { queryClient })
app.use(router)

app.mount('#app')
