<template>
  <n-form-item label="Тип задания" :show-feedback="false">
    <n-radio-group v-model:value="taskType" name="task-type" :disabled="disabled" class="type-list">
      <n-radio value="checkbox">Отметка выполнения</n-radio>
      <n-radio value="lab">Лабораторная работа</n-radio>
      <n-select
        v-if="taskType === 'lab'"
        v-model:value="templateId"
        aria-label="Шаблон лабораторной"
        class="template-select"
        placeholder="Шаблон"
        :options="templateOptions"
        :loading="templates.isLoading.value"
        :disabled="disabled || !templateOptions.length"
        :virtual-scroll="false"
      />
    </n-radio-group>
  </n-form-item>

  <template v-if="taskType === 'lab'">
    <n-alert v-if="templates.isError.value" type="error" title="Не удалось загрузить шаблоны">
      {{ errMessage(templates.error.value) }}
      <n-button text type="primary" :disabled="disabled" @click="templates.refetch()">Повторить</n-button>
    </n-alert>
    <n-alert v-else-if="templates.isSuccess.value && !templateOptions.length" type="warning">
      Нет доступных шаблонов лабораторных.
    </n-alert>
    <template v-if="selectedTemplate">
      <n-alert v-if="!imageOptions.length" type="warning">Для шаблона пока нет доступных образов.</n-alert>
      <div v-else class="lab-fields" role="group" aria-label="Настройки лабораторной">
        <div class="lab-selects">
          <n-form-item label="Образ" :show-feedback="false">
            <n-select v-model:value="image" aria-label="Образ" placeholder="Выберите образ" :options="imageOptions" :disabled="disabled" :virtual-scroll="false" />
          </n-form-item>
          <n-form-item label="Профиль сети" :show-feedback="false">
            <n-select v-model:value="network" aria-label="Профиль сети" :options="networkOptions" :disabled="disabled" :virtual-scroll="false" />
          </n-form-item>
          <n-form-item label="Дополнительный образ Worker, необязательно" :validation-status="workerImageValid ? undefined : 'error'"
            :feedback="workerImageValid ? undefined : 'Введите имя файла образа без пути'">
            <n-input v-model:value="workerImage" placeholder="Имя файла из каталога Runner" :disabled="disabled" />
          </n-form-item>
          <n-form-item label="Лимит времени, секунды" :show-feedback="false">
            <n-input-number v-model:value="timeout" :input-props="{ 'aria-label': 'Лимит времени в секундах' }" :min="1" :max="maxTaskScore"
              :validator="Number.isInteger" :placeholder="String(defaultLabTimeout)" :disabled="disabled" />
          </n-form-item>
        </div>
        <n-form-item label="Пакеты APT" :validation-status="packageError ? 'error' : undefined" :feedback="packageError">
          <n-input v-model:value="packageInput" placeholder="make, git, python3" :disabled="disabled" />
        </n-form-item>
        <text-file-field v-model="checkScript" label="Скрипт проверки (.py)" extension=".py" :max-ki-b="64" :disabled="disabled" required-content />
        <n-text depth="3">Скрипт передаёт события <code>ready</code>, <code>test</code> и <code>result</code> в stdout.</n-text>
        <text-file-field v-model="setupScript" label="Скрипт подготовки (.sh), необязательно" extension=".sh" :max-ki-b="64" :disabled="disabled" />
      </div>
    </template>
  </template>
</template>

<script setup lang="ts">
import { computed, ref, watch, watchEffect } from 'vue'
import { errMessage } from '@/shared/api/unwrap'
import { maxTaskScore, type CreateTaskType } from '../model'
import { defaultLabTimeout, labNetworks, labTemplateTitles, type LabConfig } from '../labModel'
import { useLabTemplatesQuery } from '../labQueries'
import TextFileField from './TextFileField.vue'

defineProps<{ disabled: boolean }>()
const taskType = defineModel<CreateTaskType>('type', { required: true })
const lab = defineModel<LabConfig | null>('lab', { required: true })
const templateId = ref<LabConfig['template'] | null>(null)
const image = ref<string | null>(null)
const network = ref<NonNullable<LabConfig['network']>>('isolated')
const workerImage = ref('')
const timeout = ref<number | null>(defaultLabTimeout)
const workerImageName = computed(() => workerImage.value.trim())
const workerImageValid = computed(() => !workerImageName.value ||
  (!/[\\/]/.test(workerImageName.value) && workerImageName.value !== '.' && workerImageName.value !== '..'))
const packageInput = ref('')
const checkScript = ref<string | null>()
const setupScript = ref<string | null>()
const templates = useLabTemplatesQuery(computed(() => taskType.value === 'lab'))
const templateOptions = computed(() => (templates.data.value ?? []).flatMap(template => {
  const id = template.id
  if (!id || !Object.prototype.hasOwnProperty.call(labTemplateTitles, id)) return []
  return [{ label: template.title ?? labTemplateTitles[id as LabConfig['template']], value: id as LabConfig['template'] }]
}))
const selectedTemplate = computed(() => templates.data.value?.find(template => template.id === templateId.value))
const imageOptions = computed(() => (selectedTemplate.value?.images ?? []).map(value => ({ value, label: value })))
const networkOptions = Object.entries(labNetworks).map(([value, label]) => ({ value, label }))
const packages = computed(() => [...new Set(packageInput.value.split(/[\s,]+/).filter(Boolean))])
const packageError = computed(() => {
  if (packages.value.length > 50) return 'Допускается до 50 пакетов'
  const invalid = packages.value.find(name => !/^[a-z0-9][a-z0-9+.-]*(:[a-z0-9]+)?$/.test(name))
  return invalid ? `Недопустимое имя пакета: ${invalid}` : undefined
})

watch(templateOptions, options => {
  if (!options.some(option => option.value === templateId.value)) templateId.value = options.length === 1 ? options[0].value : null
}, { immediate: true })

watch(imageOptions, options => {
  if (!options.some(option => option.value === image.value)) image.value = options.length === 1 ? options[0].value : null
}, { immediate: true })

watch(taskType, type => {
  if (type !== 'lab') {
    checkScript.value = undefined
    setupScript.value = undefined
  }
})

watchEffect(() => {
  const template = templateId.value
  const check_script = checkScript.value
  if (taskType.value !== 'lab' || !template || !image.value || !check_script?.trim() || setupScript.value === null ||
    !imageOptions.value.some(option => option.value === image.value) || packageError.value || !workerImageValid.value) {
    lab.value = null
    return
  }
  lab.value = {
    template,
    image: image.value,
    worker_image: workerImageName.value || undefined,
    network: network.value,
    packages: packages.value,
    timeout_seconds: timeout.value ?? defaultLabTimeout,
    check_script,
    setup_script: setupScript.value || undefined,
  }
})
</script>

<style scoped>
.type-list { display: grid; width: 100%; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: 12px; }
.type-list :deep(.n-radio) { grid-column: 1; }
.template-select { grid-area: 2 / 2; }
.lab-fields { display: grid; gap: 10px; }
.lab-selects { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
</style>
