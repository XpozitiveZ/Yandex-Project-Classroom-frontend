<template>
  <n-config-provider
    :theme="darkTheme"
    :theme-overrides="themeOverrides"
    :locale="ruRU"
    :date-locale="dateRuRU"
  >
    <n-global-style />
    <n-loading-bar-provider>
      <n-message-provider>
        <n-notification-provider>
          <app-layout v-if="isAuthenticated">
            <n-space align="center" style="padding: 8px 24px" v-if="!online || syncState !== 'idle'">
              <n-tag v-if="!online" type="warning">Нет сети</n-tag>
              <n-tag v-if="syncState !== 'idle'">{{ syncLabels[syncState] }}</n-tag>
              <n-button v-if="online && (syncState === 'pending' || syncState === 'failed')" size="small" @click="syncCompletion(true)">Повторить</n-button>
            </n-space>
            <router-view />
          </app-layout>
          <router-view v-else />
        </n-notification-provider>
      </n-message-provider>
    </n-loading-bar-provider>
  </n-config-provider>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useOnline } from '@vueuse/core'
import { useQueryClient } from '@tanstack/vue-query'
import { offlineRevision, syncCompletion, syncState } from '@/shared/offline/courses'
import { useRoute } from 'vue-router'
import { darkTheme, ruRU, dateRuRU } from 'naive-ui'
import { useAuthStore } from '@/shared/auth/store'
import { themeOverrides } from './theme'
import AppLayout from '@/shared/ui/layouts/AppLayout.vue'

const authStore = useAuthStore()
const route = useRoute()
const online = useOnline()
const queryClient = useQueryClient()
const syncLabels = { pending: 'Ожидает синхронизации', syncing: 'Синхронизация…', failed: 'Не удалось синхронизировать' }
watch(() => authStore.user?.user_id, async (user, previous) => {
  if (previous && user !== previous) queryClient.clear()
  await syncCompletion()
}, { immediate: true, flush: 'sync' })
watch(online, (connected) => {
  if (connected) {
    void queryClient.invalidateQueries()
    void syncCompletion()
  }
})
watch(offlineRevision, () => void queryClient.invalidateQueries({ queryKey: ['tasks'] }))
const isAuthenticated = computed(() => authStore.isAuthenticated && !route.meta.requiresGuest)
</script>

<style>
html,
body,
#app {
  background-color: #1f2326;
  color: #f1f5f3;
  margin: 0;
  padding: 0;
  min-height: 100vh;
}
</style>
