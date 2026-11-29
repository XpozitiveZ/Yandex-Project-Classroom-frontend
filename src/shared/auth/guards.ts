import { useRouter } from 'vue-router'
import { useAuthStore } from '@/shared/auth/store'

/**
 * Route guards для защиты маршрутов:
 * - requireAuth: требует авторизации
 * - requireGuest: только для неавторизованных (логин/регистрация)
 */
export function setupRouteGuards(router: any) {
  router.beforeEach((to: any, from: any, next: any) => {
    const authStore = useAuthStore()

    // Защита маршрутов требующих авторизации
    if (to.meta.requiresAuth && !authStore.isAuthenticated) {
      // Редирект на логин, потом вернёмся на изначальный маршрут
      next({
        name: 'login',
        query: { redirect: to.fullPath },
      })
      return
    }

    // Защита маршрутов только для гостей (логин/регистрация)
    if (to.meta.requiresGuest && authStore.isAuthenticated) {
      next('/courses')
      return
    }

    next()
  })
}
