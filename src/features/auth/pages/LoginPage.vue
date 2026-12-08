<template>
  <div class="auth-page">
    <n-card class="auth-card" title="Вход в систему" size="large">
      <template #header-extra>
        <n-text type="info" depth="3">Classroom LMS</n-text>
      </template>

      <n-form ref="formRef" :model="form" :rules="rules" :disabled="submitting" size="large" @submit.prevent="handleSubmit">
        <n-form-item label="Email" path="email">
          <n-input
            v-model:value="form.email"
            :input-props="{ inputmode: 'email', autocomplete: 'email' }"
            placeholder="your@email.com"
          />
        </n-form-item>

        <n-form-item label="Пароль" path="password">
          <n-input
            v-model:value="form.password"
            type="password"
            placeholder="Введите пароль"
            show-password-on="mousedown"
          />
        </n-form-item>

        <n-button
          type="primary"
          block
          size="large"
          attr-type="submit"
          :loading="submitting"
        >
          Войти
        </n-button>
      </n-form>

      <n-divider />

      <n-space horizontal style="justify-content: center">
        <n-text depth="3">Нет аккаунта?</n-text>
        <n-button text type="primary" :disabled="submitting" @click="router.push('/auth/register')">
          Зарегистрироваться
        </n-button>
      </n-space>

      <n-alert v-if="error" type="error" title="Ошибка входа" closable style="margin-top: 16px">
        {{ loginErrorMessage(error) }}
      </n-alert>
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useMessage, type FormInst, type FormRules } from 'naive-ui'
import { ApiError, errMessage } from '@/shared/api/unwrap'
import { useLoginMutation } from '../queries'

const router = useRouter()
const route = useRoute()
const message = useMessage()
const formRef = ref<FormInst>()
const submitting = ref(false)

const form = ref({
  email: '',
  password: '',
})

const rules: FormRules = {
  email: [
    {
      required: true,
      message: 'Email обязателен',
      trigger: 'blur',
    },
    {
      type: 'email',
      message: 'Некорректный email',
      trigger: 'blur',
    },
  ],
  password: [
    {
      required: true,
      message: 'Пароль обязателен',
      trigger: 'blur',
    },
    {
      min: 6,
      message: 'Пароль должен быть минимум 6 символов',
      trigger: 'blur',
    },
  ],
}

const { mutateAsync: login, error, reset } = useLoginMutation()
const loginErrorMessage = (error: Error) =>
  error instanceof ApiError && error.status === 401 ? 'Неверный email или пароль' : errMessage(error)

const handleSubmit = async () => {
  if (submitting.value || !formRef.value) return
  submitting.value = true
  reset()
  try {
    await formRef.value.validate()
    const redirect = route.query.redirect
    const target = typeof redirect === 'string' && redirect.startsWith('/') &&
      !redirect.startsWith('//') && !router.resolve(redirect).meta.requiresGuest
      ? redirect
      : '/courses'
    await login({ ...form.value })
    await router.replace(target)
    message.success('Вы вошли в систему')
  } catch {
    // Ошибки запроса и валидации отображаются в форме.
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.auth-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: #1f2326;
  padding: 24px;
}

.auth-card {
  max-width: 450px;
  width: 100%;
}
</style>
