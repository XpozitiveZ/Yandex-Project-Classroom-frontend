<template>
  <div class="file-field">
    <label :for="id">{{ label }}</label>
    <div class="file-control">
      <input :id="id" ref="input" type="file" :accept="extension" :disabled="disabled" @change="readFile" />
      <n-button v-if="selected" text size="small" :disabled="disabled" @click="clear">Убрать</n-button>
    </div>
    <n-text v-if="error" type="error" role="alert">{{ error }}</n-text>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, useId, watch } from 'vue'

const props = defineProps<{ label: string; extension: string; maxKiB: number; disabled?: boolean; requiredContent?: boolean }>()
const content = defineModel<string | null | undefined>()
const id = useId()
const input = ref<HTMLInputElement>()
const selected = ref(false)
const error = ref('')
let selection = 0

function clear() {
  selection++
  if (input.value) input.value.value = ''
  content.value = undefined
  selected.value = false
  error.value = ''
}

watch(content, value => { if (value === undefined && selected.value) clear() })
onBeforeUnmount(() => { selection++ })

async function readFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return clear()
  const current = ++selection
  selected.value = true
  error.value = ''
  content.value = null
  if (!file.name.toLowerCase().endsWith(props.extension)) {
    error.value = `Выберите файл ${props.extension}`
    return
  }
  const limit = props.maxKiB * 1024
  if (file.size > limit) {
    error.value = `Размер файла должен быть до ${props.maxKiB} КиБ`
    return
  }
  try {
    const bytes = await file.arrayBuffer()
    if (current !== selection) return
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (props.requiredContent && !text.trim()) {
      error.value = 'Файл пуст'
      return
    }
    content.value = text
  } catch {
    if (current === selection) error.value = 'Не удалось прочитать файл в UTF-8'
  }
}
</script>

<style scoped>
.file-field { display: grid; gap: 6px; }
.file-control { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.file-control input { min-width: 0; max-width: 100%; color: inherit; }
</style>
