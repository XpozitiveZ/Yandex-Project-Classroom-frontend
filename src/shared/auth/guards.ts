import type { Router } from 'vue-router'
import { useAuthStore } from '@/shared/auth/store'

export function setupRouteGuards(router: Router) {
  router.beforeEach((to) => {
    const auth = useAuthStore()
    if (to.meta.requiresAuth && !auth.isAuthenticated) {
      return { name: 'login', query: { redirect: to.fullPath } }
    }
    if (to.meta.requiresGuest && auth.isAuthenticated) return { name: 'courses' }
  })
}
