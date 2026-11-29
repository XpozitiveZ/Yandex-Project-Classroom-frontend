import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/shared/auth/store'
const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/auth/login',
      name: 'login',
      component: () => import('@/features/auth/pages/LoginPage.vue'),
      meta: { requiresGuest: true },
    },
    {
      path: '/auth/register',
      name: 'register',
      component: () => import('@/features/auth/pages/RegisterPage.vue'),
      meta: { requiresGuest: true },
    },
    {
      path: '/',
      redirect: '/courses',
    },
    {
      path: '/courses',
      name: 'courses',
      component: () => import('@/features/courses/pages/CoursesListPage.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/courses/:id',
      name: 'course',
      component: () => import('@/features/courses/pages/CourseDetailPage.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/lessons/:id',
      name: 'lesson',
      component: () => import('@/features/lessons/pages/LessonDetailPage.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/tasks/:id',
      name: 'task',
      component: () => import('@/features/tasks/pages/TaskDetailPage.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('@/pages/ProfilePage.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/pages/NotFoundPage.vue'),
    },
  ],
})

// Сессия восстанавливается в main.ts до установки роутера.
router.beforeEach((to) => {
  const authStore = useAuthStore()

  // Защита маршрутов требующих авторизации
  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  // Защита маршрутов только для гостей
  if (to.meta.requiresGuest && authStore.isAuthenticated) {
    return { name: 'courses' }
  }
})

export default router
