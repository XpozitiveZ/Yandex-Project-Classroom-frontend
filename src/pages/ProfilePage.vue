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
            <n-button @click="toggleEdit" :type="isEditing ? 'default' : 'primary'">
              {{ isEditing ? 'Отменить' : 'Редактировать' }}
            </n-button>
            <n-button @click="handleLogout" type="error" :loading="logoutPending">
              Выйти
            </n-button>
          </n-space>
        </n-space>
      </n-card>

      <!-- Форма редактирования -->
      <n-card v-if="isEditing" title="Редактирование профиля">
        <n-form :model="editForm" :rules="editRules" ref="editFormRef" size="medium">
          <n-form-item label="Email" path="email">
            <n-input v-model:value="editForm.email" type="email" disabled />
          </n-form-item>

          <n-form-item label="Имя" path="first_name">
            <n-input v-model:value="editForm.first_name" />
          </n-form-item>

          <n-form-item label="Фамилия" path="last_name">
            <n-input v-model:value="editForm.last_name" />
          </n-form-item>

          <n-space>
            <n-button type="primary" @click="handleSaveProfile" :loading="updatePending">
              Сохранить
            </n-button>
            <n-button @click="toggleEdit">Отменить</n-button>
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
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useMessage } from 'naive-ui'
import { useAuthStore } from '@/shared/auth/store'
import { useLogoutMutation, useUpdateProfileMutation } from '@/features/auth/queries'

const router = useRouter()
const message = useMessage()
const authStore = useAuthStore()

const isEditing = ref(false)
const editFormRef = ref()

const editForm = ref({
  email: authStore.user?.email || '',
  first_name: authStore.user?.first_name || '',
  last_name: authStore.user?.last_name || '',
})

const editRules = {
  email: [
    { required: true, message: 'Email обязателен', trigger: 'blur' },
    { type: 'email', message: 'Некорректный email', trigger: 'blur' },
  ],
  first_name: [
    { required: true, message: 'Имя обязательно', trigger: 'blur' },
  ],
  last_name: [
    { required: true, message: 'Фамилия обязательна', trigger: 'blur' },
  ],
}

const { mutate: logoutMutate, isPending: logoutPending } = useLogoutMutation()
const { mutate: updateProfile, isPending: updatePending } = useUpdateProfileMutation()

const toggleEdit = () => {
  isEditing.value = !isEditing.value
  if (!isEditing.value) {
    editForm.value = {
      email: authStore.user?.email || '',
      first_name: authStore.user?.first_name || '',
      last_name: authStore.user?.last_name || '',
    }
  }
}

const handleSaveProfile = async () => {
  try {
    await editFormRef.value?.validate()
    updateProfile(
      {
        first_name: editForm.value.first_name,
        last_name: editForm.value.last_name,
      },
      {
        onSuccess: () => {
          message.success('Профиль обновлён')
          isEditing.value = false
        },
        onError: () => {
          message.error('Ошибка при обновлении профиля')
        },
      }
    )
  } catch (err) {
    // Ошибки валидации уже показаны
  }
}

const handleLogout = () => {
  logoutMutate(undefined, {
    onSuccess: () => {
      message.success('Вы вышли из системы')
      router.push('/auth/login')
    },
    onError: () => {
      // Даже если логаут на сервере не удался, очищаем локально
      authStore.clearTokens()
      message.warning('Вышли из системы (локально)')
      router.push('/auth/login')
    },
  })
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
