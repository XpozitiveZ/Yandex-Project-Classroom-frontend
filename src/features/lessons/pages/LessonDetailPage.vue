<template>
  <div class="page">
    <n-spin :show="lesson.isLoading.value">
      <n-alert v-if="lesson.isError.value" type="error" title="Урок недоступен">
        {{ errMessage(lesson.error.value) }}
      </n-alert>

      <template v-else-if="lesson.data.value">
        <n-button text @click="router.push(`/courses/${courseId}`)">← К курсу</n-button>
        <n-space justify="space-between" align="start" style="margin-top: 8px">
          <n-h1 style="margin: 0">{{ lesson.data.value.title }}</n-h1>
          <n-space v-if="isTeacher">
            <n-button @click="openEdit">Редактировать</n-button>
            <n-popconfirm @positive-click="handleDelete">
              <template #trigger><n-button type="error" ghost>Удалить</n-button></template>
              Удалить урок вместе с заданиями?
            </n-popconfirm>
          </n-space>
        </n-space>

        <n-card style="margin-top: 16px">
          <div class="content">{{ lesson.data.value.description || 'Без описания' }}</div>
        </n-card>

        <n-h2 style="margin-top: 24px">Задания</n-h2>
        <n-button v-if="isTeacher" type="primary" style="margin-bottom: 12px" @click="showTask = true">
          Добавить задание
        </n-button>
        <n-spin :show="tasks.isLoading.value">
          <n-empty v-if="!tasks.isLoading.value && !tasks.data.value?.length" description="Заданий нет" />
          <n-list v-else bordered hoverable clickable>
            <n-list-item v-for="t in tasks.data.value" :key="t.task_id" @click="router.push(`/tasks/${t.task_id}`)">
              <n-thing :title="t.title" />
              <template v-if="!isTeacher" #suffix>
                <n-tag :type="t.completed ? 'success' : 'default'" size="small">
                  {{ t.completed ? 'Выполнено' : 'Не выполнено' }}
                </n-tag>
              </template>
            </n-list-item>
          </n-list>
        </n-spin>
      </template>
    </n-spin>

    <n-modal v-model:show="showEdit" preset="card" title="Редактировать урок" style="max-width: 560px">
      <n-space vertical>
        <n-input v-model:value="editForm.title" placeholder="Название" />
        <n-input v-model:value="editForm.description" type="textarea" :rows="6" />
        <n-button type="primary" :loading="update.isPending.value" :disabled="!editForm.title.trim()" @click="handleSave">
          Сохранить
        </n-button>
      </n-space>
    </n-modal>

    <n-modal v-model:show="showTask" preset="card" title="Новое задание" style="max-width: 560px">
      <n-space vertical>
        <n-input v-model:value="taskForm.title" placeholder="Название" />
        <n-input v-model:value="taskForm.description" type="textarea" :rows="5" placeholder="Описание" />
        <n-button
          type="primary"
          :loading="createTask.isPending.value"
          :disabled="!taskForm.title.trim()"
          @click="handleCreateTask"
        >
          Создать
        </n-button>
      </n-space>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useMessage } from 'naive-ui'
import { useAuthStore } from '@/shared/auth/store'
import { errMessage } from '@/shared/api/unwrap'
import { useCourseQuery } from '@/features/courses/queries'
import { useTasksQuery, useCreateTaskMutation } from '@/features/tasks/queries'
import { useLessonQuery, useUpdateLessonMutation, useDeleteLessonMutation } from '../queries'

const route = useRoute()
const router = useRouter()
const message = useMessage()
const me = useAuthStore().user

const id = computed(() => route.params.id as string)
const lesson = useLessonQuery(id)
const courseId = computed(() => lesson.data.value?.course_id ?? '')
const course = useCourseQuery(courseId)
const isTeacher = computed(() => !!me && course.data.value?.teacher_id === me.user_id)

const hasCourse = computed(() => !!courseId.value && course.isSuccess.value)
const lessonIdRef = computed<string | undefined>(() => id.value)
const tasks = useTasksQuery(courseId, lessonIdRef, isTeacher, hasCourse)

const update = useUpdateLessonMutation()
const del = useDeleteLessonMutation()
const createTask = useCreateTaskMutation()

const showEdit = ref(false)
const showTask = ref(false)
const editForm = reactive({ title: '', description: '' })
const taskForm = reactive({ title: '', description: '' })

const openEdit = () => {
  editForm.title = lesson.data.value?.title ?? ''
  editForm.description = lesson.data.value?.description ?? ''
  showEdit.value = true
}

const handleSave = () =>
  update.mutate(
    { lesson_id: id.value, title: editForm.title.trim(), description: editForm.description },
    {
      onSuccess: () => {
        message.success('Сохранено')
        showEdit.value = false
      },
      onError: (e) => message.error(errMessage(e)),
    },
  )

const handleDelete = () =>
  del.mutate(id.value, {
    onSuccess: () => {
      message.success('Урок удалён')
      router.replace(`/courses/${courseId.value}`)
    },
    onError: (e) => message.error(errMessage(e)),
  })

const handleCreateTask = () =>
  createTask.mutate(
    {
      course_id: courseId.value,
      lesson_id: id.value,
      title: taskForm.title.trim(),
      description: taskForm.description,
    },
    {
      onSuccess: () => {
        message.success('Задание создано')
        showTask.value = false
        Object.assign(taskForm, { title: '', description: '' })
      },
      onError: (e) => message.error(errMessage(e)),
    },
  )
</script>

<style scoped>
.page {
  padding: 24px;
  max-width: 900px;
  margin: 0 auto;
}
.content {
  white-space: pre-wrap;
}
</style>
