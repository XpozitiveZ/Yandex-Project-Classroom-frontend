<template>
  <n-space vertical class="lab-panel" :size="16">
    <n-card title="Среда лабораторной">
      <n-spin :show="details.isLoading.value">
        <n-alert v-if="details.isError.value" type="error" title="Не удалось загрузить настройки">
          {{ errMessage(details.error.value) }}
          <n-button v-if="!offline" text type="primary" @click="details.refetch()">Повторить</n-button>
        </n-alert>
        <template v-if="details.data.value">
          <n-tag :type="standStatus.type">{{ standStatus.label }}</n-tag>
          <dl class="lab-details">
            <template v-if="details.data.value.template">
              <dt>Шаблон</dt><dd>{{ labTemplateTitles[details.data.value.template] }}</dd>
            </template>
            <template v-if="details.data.value.image">
              <dt>Образ</dt><dd>{{ details.data.value.image }}</dd>
            </template>
            <template v-if="details.data.value.worker_image">
              <dt>Образ Worker</dt><dd>{{ details.data.value.worker_image }}</dd>
            </template>
            <template v-if="details.data.value.network">
              <dt>Сеть</dt><dd>{{ labNetworks[details.data.value.network] }}</dd>
            </template>
            <template v-if="details.data.value.packages?.length">
              <dt>Пакеты APT</dt><dd>{{ details.data.value.packages.join(', ') }}</dd>
            </template>
            <template v-if="details.data.value.checkpoint_version !== undefined">
              <dt>Версия контрольной точки</dt><dd>{{ details.data.value.checkpoint_version }}</dd>
            </template>
            <template v-if="details.data.value.timeout_seconds !== undefined">
              <dt>Лимит времени</dt><dd>{{ details.data.value.timeout_seconds }} с</dd>
            </template>
            <template v-if="details.data.value.max_score !== undefined">
              <dt>Максимальный балл</dt><dd>{{ details.data.value.max_score }}</dd>
            </template>
          </dl>
          <n-space v-if="isTeacher" vertical>
            <n-alert v-if="details.data.value.provisioning_stage || details.data.value.provisioning_reason || details.data.value.provisioning_message"
              :type="details.data.value.provisioning_status === 'error' ? 'error' : 'info'" title="Подготовка стенда">
              <div v-if="details.data.value.provisioning_stage">Этап {{ details.data.value.provisioning_stage }}</div>
              <div v-if="details.data.value.provisioning_reason">{{ details.data.value.provisioning_reason }}</div>
              <div v-if="details.data.value.provisioning_message" class="attempt-message">{{ details.data.value.provisioning_message }}</div>
            </n-alert>
            <details v-if="details.data.value.check_script">
              <summary>Скрипт проверки (.py)</summary>
              <pre class="script">{{ details.data.value.check_script }}</pre>
            </details>
            <details v-if="details.data.value.setup_script">
              <summary>Скрипт подготовки (.sh)</summary>
              <pre class="script">{{ details.data.value.setup_script }}</pre>
            </details>
            <n-popconfirm @positive-click="resetCheckpoint">
              <template #trigger>
                <n-button :disabled="offline || disabled || details.isError.value" :loading="reset.isPending.value">
                  Начать с чистого образа
                </n-button>
              </template>
              Подготовка новой версии будет поставлена в очередь. Сдача откроется после готовности ВМ.
            </n-popconfirm>
          </n-space>
        </template>
      </n-spin>
    </n-card>

    <n-card v-if="!isTeacher" title="Сдача лабораторной">
      <n-space vertical>
        <n-space align="center">
          <n-tag :type="completed ? 'success' : 'default'">{{ completed ? 'Выполнено' : 'Не выполнено' }}</n-tag>
          <n-text>Итоговая оценка · {{ scoreLabel(score, maxScore ?? details.data.value?.max_score) }}</n-text>
        </n-space>
        <n-alert v-if="busyAttempt" type="info">Попытка уже в очереди или проверяется. Статус обновится автоматически.</n-alert>
        <n-text v-else-if="offline" depth="3">Для сдачи нужна связь с сервером.</n-text>
        <n-text v-else-if="!ready" depth="3">Сдача доступна после подготовки ВМ.</n-text>
        <form v-else @submit.prevent="sendLab">
          <n-form-item label="Публичный репозиторий GitHub" :validation-status="repositoryInput && !repositoryUrl ? 'error' : undefined"
            :feedback="repositoryInput && !repositoryUrl ? 'Укажите HTTPS-ссылку на репозиторий GitHub' : 'В репозитории должна быть цель make start.'">
            <n-input ref="repositoryField" v-model:value="repositoryInput" :input-props="{ 'aria-label': 'Публичный репозиторий GitHub' }"
              placeholder="https://github.com/user/repository" :disabled="submit.isPending.value" />
          </n-form-item>
          <n-form-item label="SHA коммита, необязательно" :validation-status="revisionValid ? undefined : 'error'"
            :feedback="revisionValid ? undefined : 'Укажите SHA из 40 шестнадцатеричных символов'">
            <n-input v-model:value="revisionInput" :input-props="{ 'aria-label': 'SHA коммита' }"
              placeholder="Последний коммит, если поле пустое" :disabled="submit.isPending.value" />
          </n-form-item>
          <text-file-field v-model="envFile" label="Файл окружения (.env), необязательно" extension=".env" :max-ki-b="16" :disabled="submit.isPending.value" />
          <n-button class="submit-button" attr-type="submit" type="primary" :disabled="!canSubmit" :loading="submit.isPending.value">
            Отправить на проверку
          </n-button>
        </form>
      </n-space>
    </n-card>

    <section ref="attemptHistory" tabindex="-1" :aria-label="isTeacher ? 'Попытки студентов' : 'Мои попытки'">
      <n-card :title="isTeacher ? 'Попытки студентов' : 'Мои попытки'">
        <template v-if="!offline" #header-extra>
          <n-button size="small" :loading="attempts.isFetching.value" @click="attempts.refetch()">Обновить</n-button>
        </template>
        <div v-if="isTeacher" class="attempt-filters">
          <n-select v-model:value="studentFilter" :options="studentOptions" placeholder="Все студенты"
            :input-props="{ 'aria-label': 'Студент' }" filterable clearable />
          <n-select v-model:value="statusFilter" :options="attemptStatusOptions" placeholder="Все статусы"
            aria-label="Статус проверки" :virtual-scroll="false" clearable />
        </div>
        <n-spin :show="attempts.isLoading.value">
          <n-alert v-if="attempts.isError.value" type="error" title="Не удалось загрузить попытки">
            {{ errMessage(attempts.error.value) }}
          </n-alert>
          <n-empty v-if="attempts.data.value && !visibleAttempts.length"
            :description="hasAttemptFilters ? 'По выбранным фильтрам попыток нет' : 'Попыток пока нет'" />
          <n-list v-else-if="visibleAttempts.length" bordered>
            <n-list-item v-for="(attempt, index) in visibleAttempts" :key="attempt.attempt_id ?? index">
              <n-space vertical :size="4" class="attempt">
                <n-space align="center" :size="8">
                  <n-tag :type="attemptTag(attempt).type" size="small">{{ attemptTag(attempt).label }}</n-tag>
                  <n-text v-if="isTeacher && attempt.student_id" strong>{{ studentName(attempt.student_id) }}</n-text>
                  <n-text v-if="attempt.submitted_at" depth="3">{{ formatDate(attempt.submitted_at) }}</n-text>
                </n-space>
                <a v-if="githubRepository(attempt.repository_url ?? '')" :href="githubRepository(attempt.repository_url ?? '')" target="_blank" rel="noopener noreferrer">{{ attempt.repository_url }}</a>
                <n-text v-if="attempt.revision" depth="3">Коммит {{ attempt.revision }}</n-text>
                <n-text v-if="attempt.checkpoint_version !== undefined" depth="3">Контрольная точка {{ attempt.checkpoint_version }}</n-text>
                <n-text v-if="attempt.test_number !== undefined && attempt.test_total !== undefined">Тест {{ attempt.test_number }} из {{ attempt.test_total }}</n-text>
                <n-progress v-if="attemptTestProgress(attempt) !== undefined" type="line" :percentage="attemptTestProgress(attempt)"
                  :show-indicator="false" aria-label="Доля завершённых тестов" />
                <n-text v-if="attempt.verdict === 'OK' && attempt.score !== undefined">Баллы проверки · {{ scoreLabel(attempt.score, attempt.max_score) }}</n-text>
                <n-text v-if="attempt.reason">{{ reasonLabel(attempt.reason) }}</n-text>
                <n-text v-if="isTeacher && attempt.message" class="attempt-message">{{ attempt.message }}</n-text>
                <n-button v-if="canStartAttempt && githubRepository(attempt.repository_url ?? '')" size="small" quaternary type="primary"
                  @click="reuseRepository(attempt)">Использовать репозиторий</n-button>
              </n-space>
            </n-list-item>
          </n-list>
        </n-spin>
      </n-card>
    </section>
  </n-space>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, toRef, watch } from 'vue'
import { useMessage, type InputInst } from 'naive-ui'
import { useQueryClient } from '@tanstack/vue-query'
import type { CourseStudent } from '@/features/courses/queries'
import { useOfflineStatus } from '@/shared/api/connection'
import { refreshQueries } from '@/shared/api/queries'
import { ApiError, errMessage } from '@/shared/api/unwrap'
import {
  attemptStatusOptions, attemptTag, attemptTestProgress, githubRepository, hasActiveAttempt,
  labNetworks, labTemplateTitles, provisioningTag, reasonLabel, type LabAttempt,
} from '../labModel'
import { scoreLabel } from '../model'
import { useLabAttemptsQuery, useLabDetailsQuery, useResetLabMutation, useSubmitLabMutation } from '../labQueries'
import { studentTaskLists, taskKeys } from '../queries'
import TextFileField from './TextFileField.vue'

const props = defineProps<{
  taskId: string
  courseId: string
  isTeacher: boolean
  completed: boolean
  score?: number
  maxScore?: number
  disabled: boolean
  students: CourseStudent[]
  studentName: (id: string) => string
}>()
const offline = useOfflineStatus()
const message = useMessage()
const qc = useQueryClient()
const details = useLabDetailsQuery(toRef(props, 'taskId'), toRef(props, 'courseId'), offline)
const attempts = useLabAttemptsQuery(toRef(props, 'taskId'), toRef(props, 'courseId'), toRef(props, 'isTeacher'), offline)
const submit = useSubmitLabMutation()
const reset = useResetLabMutation()
const repositoryField = ref<InputInst>()
const repositoryInput = ref('')
const revisionInput = ref('')
const envFile = ref<string | null>()
const repositoryUrl = computed(() => githubRepository(repositoryInput.value.trim()))
const revision = computed(() => revisionInput.value.trim())
const revisionValid = computed(() => !revision.value || /^[\da-f]{40}$/i.test(revision.value))
const busyAttempt = computed(() => hasActiveAttempt(attempts.data.value))
const ready = computed(() => details.isSuccess.value && details.data.value?.provisioning_status === 'ready')
const standStatus = computed(() => provisioningTag(details.data.value?.provisioning_status, props.isTeacher))
const attemptHistory = ref<HTMLElement>()
const studentFilter = ref<string | null>(null)
const statusFilter = ref<string | null>(null)
const hasAttemptFilters = computed(() => props.isTeacher && !!(studentFilter.value || statusFilter.value))
const studentOptions = computed(() => {
  const studentIds = new Set<string>()
  for (const student of props.students) {
    if (student.user_id) studentIds.add(student.user_id)
  }
  for (const attempt of attempts.data.value ?? []) {
    if (attempt.student_id) studentIds.add(attempt.student_id)
  }
  if (studentFilter.value) studentIds.add(studentFilter.value)
  return [...studentIds].map(value => ({ value, label: props.studentName(value) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ru'))
})
const visibleAttempts = computed(() => {
  const history = attempts.data.value ?? []
  if (!hasAttemptFilters.value) return history
  return history.filter(attempt => (!studentFilter.value || attempt.student_id === studentFilter.value) &&
    (!statusFilter.value || attempt.status === statusFilter.value))
})
const finishedAttempts = computed(() => (attempts.data.value ?? [])
  .filter(attempt => attempt.status !== 'queued' && attempt.status !== 'running')
  .map(attempt => `${attempt.attempt_id}:${attempt.status}:${attempt.verdict}`).join(','))
const canStartAttempt = computed(() =>
  ready.value && attempts.isSuccess.value && !busyAttempt.value && !submit.isPending.value && !offline.value && !props.isTeacher && !props.disabled)
const canSubmit = computed(() => canStartAttempt.value && !!repositoryUrl.value && revisionValid.value && envFile.value !== null)

async function showAttemptsFor(studentId: string) {
  studentFilter.value = studentId
  statusFilter.value = null
  await nextTick()
  attemptHistory.value?.focus()
}

defineExpose({ showAttemptsFor })

async function reuseRepository(attempt: LabAttempt) {
  const repository = githubRepository(attempt.repository_url ?? '')
  if (!canStartAttempt.value || !repository) return
  repositoryInput.value = repository
  revisionInput.value = ''
  await nextTick()
  repositoryField.value?.focus()
}

watch([busyAttempt, offline, ready], ([busy, unavailable, prepared]) => {
  if (busy || unavailable || !prepared) envFile.value = undefined
})

watch(finishedAttempts, finished => {
  if (!finished || offline.value) return
  void refreshQueries(qc, props.isTeacher
    ? { queryKey: taskKeys.statuses(props.taskId) }
    : { ...studentTaskLists, queryKey: [...taskKeys.lists, props.courseId] })
}, { immediate: true })

function sendLab() {
  const repository_url = repositoryUrl.value
  if (!canSubmit.value || !repository_url) return
  submit.mutate({ courseId: props.courseId, task_id: props.taskId, repository_url,
    revision: revision.value || undefined, env_file: envFile.value || undefined }, {
    onSuccess: () => {
      envFile.value = undefined
      message.success('Попытка отправлена на проверку')
    },
    onError: error => {
      if (!(error instanceof ApiError) || error.status !== 409) return message.error(errMessage(error))
      if (busyAttempt.value) return message.warning('Предыдущая попытка ещё выполняется')
      if (!ready.value) return message.warning('Текущая версия ВМ пока недоступна для сдачи')
      return message.warning('Состояние задания изменилось. Проверьте стенд и историю попыток.')
    },
  })
}

function resetCheckpoint() {
  if (offline.value || props.disabled || !props.isTeacher || reset.isPending.value || !details.isSuccess.value) return
  reset.mutate({ task_id: props.taskId, courseId: props.courseId }, {
    onSuccess: () => message.success('Подготовка новой версии поставлена в очередь'),
    onError: error => message.error(errMessage(error)),
  })
}

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('ru-RU')
}
</script>

<style scoped>
.lab-panel { margin-top: 16px; }
.lab-details { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 16px; margin: 12px 0; }
.lab-details dt { opacity: .7; }
.lab-details dd { margin: 0; overflow-wrap: anywhere; }
.script { white-space: pre-wrap; overflow-wrap: anywhere; }
.submit-button { margin-top: 16px; }
.attempt-filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px; }
.attempt { overflow-wrap: anywhere; }
.attempt a { color: #63e2b7; }
.attempt-message { white-space: pre-wrap; }
@media (max-width: 520px) {
  .lab-details { grid-template-columns: 1fr; gap: 4px; }
  .lab-details dd { margin-bottom: 8px; }
  .attempt-filters { grid-template-columns: 1fr; }
}
</style>
