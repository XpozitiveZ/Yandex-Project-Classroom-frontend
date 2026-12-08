<template>
  <div class="page">
    <n-space justify="space-between" align="center">
      <n-h1 style="margin: 0">Курсы</n-h1>
      <n-space>
        <n-button :disabled="offline || saving" @click="showJoin = true">Вступить по коду</n-button>
        <n-button type="primary" :disabled="offline || saving" @click="showCreate = true">Создать курс</n-button>
      </n-space>
    </n-space>

    <n-tabs v-model:value="tab" type="line" style="margin-top: 16px">
      <n-tab-pane name="mine" tab="Мои курсы">
        <n-spin :show="mine.isLoading.value">
          <n-alert v-if="mine.isError.value" type="error" title="Не удалось загрузить курсы">
            {{ errMessage(mine.error.value) }}
          </n-alert>
          <n-empty v-if="mine.isSuccess.value && !mine.data.value?.length" :description="offline ? 'Нет курсов, сохранённых офлайн' : 'Пока нет курсов'" />
          <div v-else-if="mine.data.value?.length" class="grid">
            <n-card
              v-for="c in mine.data.value"
              :key="c.course_id"
              hoverable
              class="clickable"
              @click="router.push(`/courses/${c.course_id}`)"
            >
              <template #header>{{ c.title }}</template>
              <template #header-extra>
                <n-tag v-if="c.teacher_id === auth.user?.user_id" type="success" size="small">Учитель</n-tag>
                <n-tag v-else size="small">Студент</n-tag>
              </template>
              <n-ellipsis :line-clamp="3">{{ c.description }}</n-ellipsis>
              <n-space style="margin-top: 8px">
                <n-tag v-if="c.public" size="small" type="info">Публичный</n-tag>
                <n-tag v-if="!c.visibility" size="small" type="warning">Скрыт от учеников</n-tag>
              </n-space>
            </n-card>
          </div>
        </n-spin>
      </n-tab-pane>

      <n-tab-pane name="catalog" tab="Каталог" :disabled="offline">
        <n-input v-model:value="searchInput" placeholder="Поиск по названию" clearable style="max-width: 360px" />
        <n-spin :show="catalog.isLoading.value">
          <n-alert v-if="catalog.isError.value" type="error" title="Не удалось загрузить каталог" style="margin-top: 12px">
            {{ errMessage(catalog.error.value) }}
          </n-alert>
          <n-empty v-if="catalog.isSuccess.value && !catalog.data.value?.courses?.length" description="Ничего не найдено" style="margin-top: 24px" />
          <div v-else-if="catalog.data.value?.courses?.length" class="grid" style="margin-top: 12px">
            <n-card v-for="c in catalog.data.value?.courses" :key="c.course_id" :title="c.title">
              <n-ellipsis :line-clamp="3">{{ c.description }}</n-ellipsis>
              <template #action>
                <n-button v-if="c.is_member" @click="router.push(`/courses/${c.course_id}`)">Открыть</n-button>
                <n-button
                  v-else
                  type="primary"
                  :disabled="saving"
                  :loading="joinPublic.isPending.value && joinPublic.variables.value === c.course_id"
                  @click="handleJoinPublic(c.course_id)"
                >
                  Вступить
                </n-button>
              </template>
            </n-card>
          </div>
        </n-spin>
        <n-pagination
          v-if="totalPages > 1"
          :page="page + 1"
          :page-count="totalPages"
          style="margin-top: 16px"
          @update:page="(p: number) => (page = p - 1)"
        />
      </n-tab-pane>
    </n-tabs>

    <n-modal v-model:show="showCreate" :mask-closable="!create.isPending.value" :close-on-esc="!create.isPending.value" :closable="!create.isPending.value" preset="card" title="Новый курс" style="max-width: 520px">
      <n-form :model="form" :disabled="saving" @submit.prevent="handleCreate">
        <n-form-item label="Название">
          <n-input v-model:value="form.title" placeholder="Название курса" />
        </n-form-item>
        <n-form-item label="Описание">
          <n-input v-model:value="form.description" type="textarea" :rows="3" />
        </n-form-item>
        <n-form-item label="Публичный (виден в каталоге, можно вступить без приглашения)">
          <n-switch v-model:value="form.public" />
        </n-form-item>
        <n-form-item label="Виден ученикам">
          <n-switch v-model:value="form.visibility" />
        </n-form-item>
        <n-button type="primary" attr-type="submit" :loading="create.isPending.value" :disabled="!form.title.trim()">
          Создать
        </n-button>
      </n-form>
    </n-modal>

    <n-modal v-model:show="showJoin" :mask-closable="!joinCode.isPending.value" :close-on-esc="!joinCode.isPending.value" :closable="!joinCode.isPending.value" preset="card" title="Вступить по коду" style="max-width: 420px">
      <n-space vertical>
        <n-input v-model:value="code" :disabled="saving" placeholder="Код приглашения" @keyup.enter="handleJoinCode" />
        <n-button type="primary" :loading="joinCode.isPending.value" :disabled="!code.trim()" @click="handleJoinCode">
          Вступить
        </n-button>
      </n-space>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useMessage } from 'naive-ui'
import { refDebounced } from '@vueuse/core'
import { useAuthStore } from '@/shared/auth/store'
import { errMessage } from '@/shared/api/unwrap'
import { useOfflineStatus } from '@/shared/api/connection'
import {
  useCoursesQuery,
  usePublicCoursesQuery,
  useCreateCourseMutation,
  useJoinByCodeMutation,
  useJoinPublicMutation,
} from '../queries'

const PAGE_SIZE = 12
const router = useRouter()
const message = useMessage()
const auth = useAuthStore()
const offline = useOfflineStatus()

const tab = ref('mine')
watch(offline, (unavailable) => { if (unavailable) tab.value = 'mine' })
const mine = useCoursesQuery()

const searchInput = ref('')
const search = refDebounced(searchInput, 300)
const page = ref(0)
watch(search, () => { page.value = 0 }, { flush: 'sync' })
const catalog = usePublicCoursesQuery(search, page, PAGE_SIZE, computed(() => tab.value === 'catalog'))
const totalPages = computed(() => Math.ceil((catalog.data.value?.total ?? 0) / PAGE_SIZE))
watch(catalog.data, (data) => {
  if (data && page.value >= totalPages.value) page.value = Math.max(0, totalPages.value - 1)
})

const create = useCreateCourseMutation()
const joinCode = useJoinByCodeMutation()
const joinPublic = useJoinPublicMutation()
const saving = computed(() => create.isPending.value || joinCode.isPending.value || joinPublic.isPending.value)

const showCreate = ref(false)
const showJoin = ref(false)
const code = ref('')
const form = reactive({ title: '', description: '', public: false, visibility: true })

const handleCreate = () => {
  const title = form.title.trim()
  if (offline.value || saving.value || !title) return
  create.mutate(
    { ...form, title },
    {
      onSuccess: (c) => {
        message.success('Курс создан')
        showCreate.value = false
        Object.assign(form, { title: '', description: '', public: false, visibility: true })
        if (c?.course_id) router.push(`/courses/${c.course_id}`)
      },
      onError: (e) => message.error(errMessage(e)),
    },
  )
}

const handleJoinCode = () => {
  const inviteCode = code.value.trim()
  if (offline.value || saving.value || !inviteCode) return
  joinCode.mutate(inviteCode, {
    onSuccess: (r) => {
      message.success('Вы вступили в курс')
      showJoin.value = false
      code.value = ''
      const id = r.enrollment?.course_id
      if (id) router.push(`/courses/${id}`)
    },
    onError: (e) => message.error(errMessage(e, 'Не удалось вступить: код неверный или просрочен')),
  })
}

const handleJoinPublic = (id?: string) => {
  if (offline.value || saving.value || !id) return
  joinPublic.mutate(id, {
    onSuccess: () => {
      message.success('Вы вступили в курс')
      router.push(`/courses/${id}`)
    },
    onError: (e) => message.error(errMessage(e)),
  })
}
</script>

<style scoped>
.page { padding: 24px; max-width: 1100px; margin: 0 auto; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
.clickable { cursor: pointer; }
</style>
