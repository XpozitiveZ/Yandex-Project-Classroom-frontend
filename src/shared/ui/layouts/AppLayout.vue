<template>
  <n-layout style="min-height: 100vh">
    <!-- Header с логотипом и меню -->
    <n-layout-header bordered style="padding: 0 24px; height: 60px; display: flex; align-items: center; justify-content: space-between">
      <div style="display: flex; align-items: center; gap: 24px">
        <router-link to="/courses" style="text-decoration: none">
          <n-text strong style="color: #22c55e; font-size: 18px">Classroom</n-text>
        </router-link>

        <!-- Горизонтальное меню (desktop) -->
        <n-menu
          mode="horizontal"
          :options="menuOptions"
          :value="activeKey"
          style="display: none"
          @update:value="handleMenuClick"
        />

        <!-- Мобильное меню (drawer) -->
        <n-button v-if="isMobile" text size="small" @click="showDrawer = true">
          <template #icon>
            <n-icon>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </n-icon>
          </template>
        </n-button>
        <n-tag v-if="offline" role="status" type="warning" size="small" title="Сервер недоступен. Открываются сохранённые данные.">Offline</n-tag>
      </div>

      <n-space align="center" size="small">
        <n-button v-if="!offline && syncState === 'failed'" text size="small" @click="syncCompletion(true)">Повторить синхронизацию</n-button>
        <n-tag v-else-if="!offline && syncState === 'syncing'" size="small">Синхронизация…</n-tag>
        <n-dropdown v-if="!isMobile" :options="profileMenuOptions" @select="handleProfileMenuSelect">
          <n-button text>
            <n-space align="center" size="small">
              <n-avatar :size="32" :src="avatarUrl" color="#22c55e">
                {{ userInitials }}
              </n-avatar>
              <span>{{ authStore.user?.first_name }}</span>
            </n-space>
          </n-button>
        </n-dropdown>
        <n-avatar v-else :size="32" :src="avatarUrl" color="#22c55e">
          {{ userInitials }}
        </n-avatar>
      </n-space>
    </n-layout-header>

    <!-- Drawer для мобильного меню -->
    <n-drawer v-model:show="showDrawer" :width="300" placement="left">
      <n-drawer-content title="Меню" :closable="true">
        <n-menu :options="menuOptions" :value="activeKey" @update:value="handleMobileMenuClick" />
        <n-divider />
        <n-space vertical style="width: 100%">
          <router-link to="/profile" style="text-decoration: none" @click="showDrawer = false">
            <n-button block>Профиль</n-button>
          </router-link>
          <n-button block type="error" @click="handleLogout">Выйти</n-button>
        </n-space>
      </n-drawer-content>
    </n-drawer>

    <!-- Контент -->
    <n-layout-content style="min-height: calc(100vh - 60px)">
      <slot />
    </n-layout-content>
  </n-layout>
</template>

<script setup lang="ts">
import { computed, ref, h } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useWindowSize } from '@vueuse/core'
import { useAuthStore } from '@/shared/auth/store'
import { useLogout } from '@/features/auth/queries'
import { useOfflineStatus } from '@/shared/api/connection'
import { syncCompletion, syncState } from '@/shared/offline/courses'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const { width } = useWindowSize()
const offline = useOfflineStatus()

const isMobile = computed(() => width.value < 768)
const showDrawer = ref(false)

// Инициалы юзера для аватара
const userInitials = computed(() => {
  if (!authStore.user) return '?'
  const first = authStore.user.first_name?.[0] || ''
  const last = authStore.user.last_name?.[0] || ''
  return (first + last).toUpperCase()
})

const avatarUrl = computed(() => {
  // Заглушка для аватара (можно добавить фото позже)
  return ''
})

// Меню навигации
const menuOptions = [
  {
    label: () => h(RouterLink, { to: '/courses' }, { default: () => 'Курсы' }),
    key: 'courses',
  },
  {
    label: () => h(RouterLink, { to: '/profile' }, { default: () => 'Профиль' }),
    key: 'profile',
  },
]

const activeKey = computed(() => {
  if (route.path.startsWith('/profile')) return 'profile'
  if (route.path.startsWith('/courses')) return 'courses'
  return 'courses'
})

const handleMenuClick = (key: string) => {
  if (key === 'courses') router.push('/courses')
  if (key === 'profile') router.push('/profile')
}

const handleMobileMenuClick = (key: string) => {
  handleMenuClick(key)
  showDrawer.value = false
}

// Меню профиля (выпадающее)
const profileMenuOptions = [
  {
    label: 'Профиль',
    key: 'profile',
  },
  {
    type: 'divider',
    key: 'd1',
  },
  {
    label: 'Выйти',
    key: 'logout',
  },
]

const handleLogout = useLogout()

const handleProfileMenuSelect = (key: string) => {
  if (key === 'profile') {
    router.push('/profile')
  } else if (key === 'logout') {
    handleLogout()
  }
}

</script>

<style scoped>
:deep(.n-menu) {
  background-color: transparent;
  border: none;
}

:deep(.n-layout-header) {
  background-color: #252a2d;
  border-bottom: 1px solid #3a4147;
}
</style>
