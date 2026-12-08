import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query'
import router from './router'
import { restoreSession } from '@/shared/auth/session'
import { setupApiInterceptors } from '@/shared/api/interceptors'
import { isConnectionError } from '@/shared/api/connection'
import { offlineUser } from '@/shared/offline/courses'
import { hydrateOfflineCourses } from './hydrateOfflineCourses'
import App from './App.vue'
import './styles/global.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 60 * 60 * 1000,
      retry: (failureCount, error) => navigator.onLine && failureCount < 2 && isConnectionError(error),
      networkMode: 'always',
      refetchOnReconnect: 'always',
    },
    mutations: {
      networkMode: 'always',
    },
  },
})

const app = createApp(App)
app.use(createPinia())
restoreSession()
setupApiInterceptors(router)
app.use(VueQueryPlugin, { queryClient })

void hydrateOfflineCourses(queryClient, offlineUser()).catch(() => undefined).then(() => {
  app.use(router)
  app.mount('#app')
})
