<template>
  <div class="profile-container">
    <n-space vertical :size="24">
      <n-h1>Профиль</n-h1>

      <!-- Информация юзера -->
      <n-card title="Информация об аккаунте">
        <n-space vertical :size="16">
          <div class="profile-row">
            <n-text depth="2" strong>Email:</n-text>
            <n-text>{{ authStore.user?.email }}</n-text>
          </div>

          <div class="profile-row">
            <n-text depth="2" strong>Имя:</n-text>
            <n-text>{{ authStore.user?.first_name }}</n-text>
          </div>

          <div class="profile-row">
            <n-text depth="2" strong>Фамилия:</n-text>
            <n-text>{{ authStore.user?.last_name }}</n-text>
          </div>

          <div class="profile-row" v-if="authStore.user?.is_superuser">
            <n-text depth="2" strong>Статус:</n-text>
            <n-tag type="success">Администратор</n-tag>
          </div>

          <n-divider />

          <n-space>
            <n-button @click="toggleEdit" :disabled="saving" :type="isEditing ? 'default' : 'primary'">
              {{ isEditing ? 'Отменить' : 'Редактировать' }}
            </n-button>
            <n-button @click="handleLogout" type="error">
              Выйти
            </n-button>
          </n-space>
        </n-space>
      </n-card>

      <!-- Форма редактирования -->
      <n-card v-if="isEditing" title="Редактирование профиля">
        <n-form ref="editFormRef" :model="editForm" :rules="editRules" :disabled="saving" size="medium" @submit.prevent="handleSaveProfile">
          <n-form-item label="Email">
            <n-input v-model:value="editForm.email" disabled />
          </n-form-item>

          <n-form-item label="Имя" path="first_name">
            <n-input v-model:value="editForm.first_name" :input-props="{ 'aria-label': 'Имя' }" />
          </n-form-item>

          <n-form-item label="Фамилия" path="last_name">
            <n-input v-model:value="editForm.last_name" :input-props="{ 'aria-label': 'Фамилия' }" />
          </n-form-item>

          <n-space>
            <n-button type="primary" attr-type="submit" :disabled="!hasChanges" :loading="saving">
              Сохранить
            </n-button>
            <n-button :disabled="saving" @click="toggleEdit">Отменить</n-button>
          </n-space>
        </n-form>
      </n-card>

      <!-- Сессия -->
      <n-card title="Сессия">
        <n-space vertical>
          <n-text type="tertiary">
            Вы авторизованы как {{ authStore.user?.first_name }} {{ authStore.user?.last_name }}
          </n-text>
          <n-text type="tertiary" depth="3">
            Токен сохранён в localStorage и автоматически восстанавливается при перезагрузке
          </n-text>
        </n-space>
      </n-card>
    </n-space>
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue'
import { useMessage, type FormInst, type FormRules } from 'naive-ui'
import { errMessage } from '@/shared/api/unwrap'
import { useAuthStore } from '@/shared/auth/store'
import { useLogout, useUpdateProfileMutation } from '@/features/auth/queries'

const message = useMessage()
const authStore = useAuthStore()

const isEditing = ref(false)
const editFormRef = ref<FormInst>()

const editForm = ref({
  email: authStore.user?.email || '',
  first_name: authStore.user?.first_name || '',
  last_name: authStore.user?.last_name || '',
})

const changes = computed(() => {
  const updated: { first_name?: string; last_name?: string } = {}
  for (const field of ['first_name', 'last_name'] as const) {
    const value = editForm.value[field].trim()
    if (value !== (authStore.user?.[field].trim() ?? '')) updated[field] = value
  }
  return updated
})
const hasChanges = computed(() => Object.keys(changes.value).length > 0)
const validName = (value: string | undefined) => value === undefined || (value.length > 0 && [...value].length <= 100)

const editRules: FormRules = {
  first_name: [
    { validator: () => validName(changes.value.first_name), message: 'Введите имя длиной от 1 до 100 символов', trigger: 'blur' },
  ],
  last_name: [
    { validator: () => validName(changes.value.last_name), message: 'Введите фамилию длиной от 1 до 100 символов', trigger: 'blur' },
  ],
}

const handleLogout = useLogout()
const { mutate: updateProfile, isPending: updatePending } = useUpdateProfileMutation()
const validating = ref(false)
const saving = computed(() => validating.value || updatePending.value)
let active = true
onScopeDispose(() => { active = false })

const toggleEdit = () => {
  if (saving.value) return
  isEditing.value = !isEditing.value
  if (isEditing.value) {
    editForm.value = {
      email: authStore.user?.email ?? '',
      first_name: authStore.user?.first_name ?? '',
      last_name: authStore.user?.last_name ?? '',
    }
  }
}

const handleSaveProfile = async () => {
  if (saving.value || !editFormRef.value || !hasChanges.value) return
  validating.value = true
  try {
    await editFormRef.value.validate()
    if (!active) return
    updateProfile(changes.value, {
      onSuccess: () => {
        message.success('Профиль обновлён')
        isEditing.value = false
      },
      onError: (error) => message.error(errMessage(error, 'Не удалось обновить профиль')),
    })
  } catch {
    // Ошибки валидации отображаются в форме.
  } finally {
    validating.value = false
  }
}
</script>

<style scoped>
.profile-container {
  max-width: 600px;
  margin: 0 auto;
  padding: 24px;
}

.profile-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 32px;
}
</style>
