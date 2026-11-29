<template>
  <div class="auth-page">
    <n-card class="auth-card" title="Вход в систему" size="large">
      <template #header-extra>
        <n-text type="info" depth="3">Classroom LMS</n-text>
      </template>

      <n-form ref="formRef" :model="form" :rules="rules" size="large">
        <n-form-item label="Email" path="email">
          <n-input
            v-model:value="form.email"
            type="email"
            placeholder="your@email.com"
            @keyup.enter="handleSubmit"
          />
        </n-form-item>

        <n-form-item label="Пароль" path="password">
          <n-input
            v-model:value="form.password"
            type="password"
            placeholder="Введите пароль"
            show-password-on="mousedown"
            @keyup.enter="handleSubmit"
          />
        </n-form-item>

        <n-button
          type="primary"
          block
          size="large"
          :loading="isPending"
          @click="handleSubmit"
        >
          Войти
        </n-button>
      </n-form>

      <n-divider />

      <n-space horizontal style="justify-content: center">
        <n-text depth="3">Нет аккаунта?</n-text>
        <n-button text tag="a" href="/auth/register" type="primary">
          Зарегистрироваться
        </n-button>
      </n-space>

      <n-alert v-if="error" type="error" title="Ошибка входа" closable style="margin-top: 16px">
        Неверный email или пароль
      </n-alert>
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useMessage } from 'naive-ui'
import { useLoginMutation } from '../queries'

const router = useRouter()
const route = useRoute()
const message = useMessage()
const formRef = ref()

const form = ref({
  email: '',
  password: '',
})

const rules = {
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

const { mutateAsync: login, isPending, error } = useLoginMutation()

const handleSubmit = async () => {
  if (isPending.value) return
  try {
    await formRef.value?.validate()
  } catch {
    return // Ошибки показаны в форме.
  }

  const redirect = route.query.redirect
  const target = typeof redirect === 'string' && redirect.startsWith('/') &&
    !redirect.startsWith('//') && !router.resolve(redirect).meta.requiresGuest
    ? redirect
    : '/courses'

  try {
    await login(form.value)
  } catch {
    message.error('Не удалось войти')
    return
  }

  await router.replace(target)
  message.success('Вы вошли в систему')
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
