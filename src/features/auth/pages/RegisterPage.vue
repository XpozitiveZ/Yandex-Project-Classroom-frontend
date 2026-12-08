<template>
  <div class="auth-page">
    <n-card class="auth-card" title="Регистрация" size="large">
      <template #header-extra>
        <n-text type="info" depth="3">Создайте аккаунт</n-text>
      </template>

      <n-form ref="formRef" :model="form" :rules="rules" :disabled="submitting" size="large" @submit.prevent="handleSubmit">
        <n-form-item label="Email" path="email">
          <n-input
            v-model:value="form.email"
            :input-props="{ inputmode: 'email', autocomplete: 'email' }"
            placeholder="your@email.com"
          />
        </n-form-item>

        <n-form-item label="Имя" path="first_name">
          <n-input
            v-model:value="form.first_name"
            placeholder="Иван"
          />
        </n-form-item>

        <n-form-item label="Фамилия" path="last_name">
          <n-input
            v-model:value="form.last_name"
            placeholder="Иванов"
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

        <n-form-item label="Подтверждение" path="password_confirm">
          <n-input
            v-model:value="form.password_confirm"
            type="password"
            placeholder="Повторите пароль"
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
          Зарегистрироваться
        </n-button>
      </n-form>

      <n-divider />

      <n-space horizontal style="justify-content: center">
        <n-text depth="3">Уже есть аккаунт?</n-text>
        <n-button text type="primary" :disabled="submitting" @click="router.push('/auth/login')">
          Войти
        </n-button>
      </n-space>

      <n-alert v-if="error" type="error" title="Ошибка регистрации" closable style="margin-top: 16px">
        {{ errMessage(error) }}
      </n-alert>
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useMessage, type FormInst, type FormRules, type FormItemRule } from 'naive-ui'
import { errMessage } from '@/shared/api/unwrap'
import { useRegisterMutation } from '../queries'

const router = useRouter()
const message = useMessage()
const formRef = ref<FormInst>()
const submitting = ref(false)

const form = ref({
  email: '',
  first_name: '',
  last_name: '',
  password: '',
  password_confirm: '',
})

const validatePasswordMatch = (_rule: FormItemRule, value: string) => {
  if (value !== form.value.password) {
    return Promise.reject(new Error('Пароли не совпадают'))
  }
  return Promise.resolve()
}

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
  first_name: [
    {
      required: true,
      message: 'Имя обязательно',
      trigger: 'blur',
    },
  ],
  last_name: [
    {
      required: true,
      message: 'Фамилия обязательна',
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
  password_confirm: [
    {
      required: true,
      message: 'Подтверждение пароля обязательно',
      trigger: 'blur',
    },
    {
      validator: validatePasswordMatch,
      trigger: 'blur',
    },
  ],
}

const { mutateAsync: register, error, reset } = useRegisterMutation()

const handleSubmit = async () => {
  if (submitting.value || !formRef.value) return
  submitting.value = true
  reset()
  try {
    await formRef.value.validate()
    const { email, first_name, last_name, password } = form.value
    await register({ email, first_name, last_name, password })
    await router.replace('/auth/login')
    message.success('Аккаунт создан. Теперь войдите.')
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
