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
          <app-layout v-if="isAuthenticated" :key="authStore.sessionId">
            <router-view :key="route.path" />
          </app-layout>
          <router-view v-else-if="!route.meta.requiresAuth" />
        </n-notification-provider>
      </n-message-provider>
    </n-loading-bar-provider>
  </n-config-provider>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useOnline } from '@vueuse/core'
import { useQueryClient } from '@tanstack/vue-query'
import { completionRevision, syncCompletion } from '@/shared/offline/courses'
import { apiClient } from '@/shared/api'
import { connectionCheck, isServerUnavailable, isTransportError, serverUnavailable } from '@/shared/api/connection'
import { refreshQueries } from '@/shared/api/queries'
import { studentTaskLists } from '@/features/tasks/queries'
import { useRoute } from 'vue-router'
import { darkTheme, ruRU, dateRuRU } from 'naive-ui'
import { useAuthStore } from '@/shared/auth/store'
import { themeOverrides } from './theme'
import AppLayout from '@/shared/ui/layouts/AppLayout.vue'

const authStore = useAuthStore()
const route = useRoute()
const online = useOnline()
const queryClient = useQueryClient()
watch(() => authStore.sessionId, (_, previous) => {
  if (previous !== undefined) queryClient.clear()
  void syncCompletion()
}, { immediate: true, flush: 'sync' })
watch([online, () => authStore.sessionId], ([connected], previous, onCleanup) => {
  if (!connected || !authStore.isAuthenticated) return
  const controller = new AbortController()
  let checking = false
  const checkConnection = async () => {
    if (checking || document.visibilityState === 'hidden') return
    checking = true
    try {
      const { response } = await apiClient.GET('/ping', { signal: controller.signal, cache: 'no-store', parseAs: 'text' })
      if (controller.signal.aborted) return
      const recovering = serverUnavailable.value
      serverUnavailable.value = isServerUnavailable(response.status)
      if (serverUnavailable.value) return
      if (recovering && response.ok) {
        void queryClient.refetchQueries({ type: 'active' }, { cancelRefetch: false })
      }
      if (response.ok) void syncCompletion()
    } catch (error) {
      if (!controller.signal.aborted && isTransportError(error)) serverUnavailable.value = true
    } finally {
      checking = false
    }
  }
  if (previous?.[0] === false) void checkConnection()
  const stopChecking = watch(connectionCheck, checkConnection)
  const timer = window.setInterval(checkConnection, 10_000)
  onCleanup(() => {
    stopChecking()
    clearInterval(timer)
    controller.abort()
  })
}, { immediate: true })
watch(completionRevision, () => void refreshQueries(queryClient, studentTaskLists))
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
