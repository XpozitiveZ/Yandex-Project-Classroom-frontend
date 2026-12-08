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
            <n-button :disabled="offline || del.isPending.value" @click="openEdit">Редактировать</n-button>
            <n-popconfirm @positive-click="handleDelete">
              <template #trigger><n-button type="error" ghost :loading="del.isPending.value" :disabled="offline || update.isPending.value || createTask.isPending.value">Удалить</n-button></template>
              Удалить урок вместе с заданиями?
            </n-popconfirm>
          </n-space>
        </n-space>

        <n-card style="margin-top: 16px">
          <div class="content">{{ lesson.data.value.description || 'Без описания' }}</div>
        </n-card>

        <n-h2 style="margin-top: 24px">Задания</n-h2>
        <n-button v-if="isTeacher" type="primary" style="margin-bottom: 12px" :disabled="offline || del.isPending.value" @click="showTask = true">
          Добавить задание
        </n-button>
        <n-spin :show="course.isLoading.value || tasks.isLoading.value">
          <n-alert v-if="course.isError.value || tasks.isError.value" type="error" title="Не удалось загрузить задания">
            {{ errMessage(course.error.value ?? tasks.error.value) }}
          </n-alert>
          <n-empty v-if="tasks.isSuccess.value && !tasks.data.value?.length" description="Заданий нет" />
          <n-list v-else-if="tasks.data.value?.length" bordered hoverable clickable>
            <n-list-item v-for="t in tasks.data.value" :key="t.task_id" @click="router.push(`/tasks/${t.task_id}`)">
              <n-thing :title="t.title" />
              <template #suffix>
                <n-space v-if="t.task_type === 'lab'" align="center" size="small">
                  <n-tag :type="t.completed ? 'success' : 'default'" size="small">
                    {{ !isTeacher && t.completed ? 'Выполнено' : 'Лабораторная работа' }}
                  </n-tag>
                  <n-text v-if="!isTeacher && t.score !== undefined">{{ scoreLabel(t.score, t.max_score) }}</n-text>
                </n-space>
                <n-tag v-else-if="isTeacher && t.task_type === 'text'" size="small">Текстовый ответ</n-tag>
                <n-tag v-else-if="!isTeacher && t.task_type === 'text'" :type="submissionTag(t.submission_status).type" size="small">
                  {{ submissionTag(t.submission_status).label }}
                </n-tag>
                <n-tag v-else-if="!isTeacher" :type="t.completed ? 'success' : 'default'" size="small">
                  {{ t.completed ? 'Выполнено' : 'Не выполнено' }}
                </n-tag>
              </template>
            </n-list-item>
          </n-list>
        </n-spin>
      </template>
    </n-spin>

    <n-modal v-model:show="showEdit" :mask-closable="!update.isPending.value" :close-on-esc="!update.isPending.value" :closable="!update.isPending.value" preset="card" title="Редактировать урок" style="max-width: 560px">
      <n-space vertical>
        <n-input v-model:value="editForm.title" :disabled="update.isPending.value" placeholder="Название" />
        <n-input v-model:value="editForm.description" :disabled="update.isPending.value" type="textarea" :rows="6" />
        <n-button type="primary" :loading="update.isPending.value" :disabled="offline || !editForm.title.trim()" @click="handleSave">
          Сохранить
        </n-button>
      </n-space>
    </n-modal>

    <n-modal v-model:show="showTask" :mask-closable="!createTask.isPending.value" :close-on-esc="!createTask.isPending.value" :closable="!createTask.isPending.value" preset="card" title="Новое задание" style="max-width: 560px">
      <n-space vertical>
        <n-input v-model:value="taskForm.title" :disabled="createTask.isPending.value" placeholder="Название" />
        <n-input v-model:value="taskForm.description" :disabled="createTask.isPending.value" type="textarea" :rows="5" placeholder="Условие задания" />
        <task-type-fields
          v-if="showTask"
          v-model:type="taskForm.task_type"
          v-model:lab="labConfig"
          :disabled="offline || createTask.isPending.value"
        />
        <n-form-item :label="taskForm.task_type === 'lab' ? 'Максимальный балл' : 'Максимальный балл, необязательно'" :show-feedback="false">
          <n-input-number v-model:value="taskForm.max_score" :input-props="{ 'aria-label': 'Максимальный балл' }" :min="1" :max="maxTaskScore"
            :validator="Number.isInteger" :disabled="offline || createTask.isPending.value" />
        </n-form-item>
        <n-button
          type="primary"
          :loading="createTask.isPending.value"
          :disabled="offline || !canCreateTask"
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
import { useOfflineStatus } from '@/shared/api/connection'
import { useCourseQuery } from '@/features/courses/queries'
import { useTasksQuery, useCreateTaskMutation } from '@/features/tasks/queries'
import { maxTaskScore, scoreLabel, submissionTag, type CreateTaskType } from '@/features/tasks/model'
import type { LabConfig } from '@/features/tasks/labModel'
import TaskTypeFields from '@/features/tasks/components/TaskTypeFields.vue'
import { useLessonQuery, useUpdateLessonMutation, useDeleteLessonMutation } from '../queries'

const route = useRoute()
const router = useRouter()
const message = useMessage()
const auth = useAuthStore()
const offline = useOfflineStatus()

const id = computed(() => route.params.id as string)
const lesson = useLessonQuery(id)
const courseId = computed(() => lesson.data.value?.course_id ?? '')
const course = useCourseQuery(courseId)
const isTeacher = computed(() => !!auth.user && course.data.value?.teacher_id === auth.user.user_id)

const hasCourse = computed(() => !!courseId.value && course.isSuccess.value)
const lessonIdRef = computed<string | undefined>(() => id.value)
const tasks = useTasksQuery(courseId, lessonIdRef, isTeacher, hasCourse)

const update = useUpdateLessonMutation()
const del = useDeleteLessonMutation()
const createTask = useCreateTaskMutation()

const showEdit = ref(false)
const showTask = ref(false)
const editForm = reactive({ title: '', description: '' })
const emptyTaskForm = () => ({ title: '', description: '', task_type: 'checkbox' as CreateTaskType, max_score: null as number | null })
const taskForm = reactive(emptyTaskForm())
const labConfig = ref<LabConfig | null>(null)
const canCreateTask = computed(() => !!(taskForm.title.trim() && taskForm.description.trim()) &&
  (taskForm.task_type !== 'lab' || (!!labConfig.value && taskForm.max_score !== null)))

const openEdit = () => {
  editForm.title = lesson.data.value?.title ?? ''
  editForm.description = lesson.data.value?.description ?? ''
  showEdit.value = true
}

const handleSave = () => {
  const title = editForm.title.trim()
  if (offline.value || update.isPending.value || del.isPending.value || !title) return
  update.mutate(
    { courseId: courseId.value, lesson_id: id.value, title, description: editForm.description },
    {
      onSuccess: () => {
        message.success('Сохранено')
        showEdit.value = false
      },
      onError: (e) => message.error(errMessage(e)),
    },
  )
}

const handleDelete = () => {
  if (offline.value || del.isPending.value || update.isPending.value || createTask.isPending.value) return
  const parentId = courseId.value
  del.mutate({ courseId: parentId, lessonId: id.value }, {
    onSuccess: () => {
      message.success('Урок удалён')
      router.replace(parentId ? `/courses/${parentId}` : '/courses')
    },
    onError: (e) => message.error(errMessage(e)),
  })
}

const handleCreateTask = () => {
  if (offline.value || createTask.isPending.value || del.isPending.value || !courseId.value || !canCreateTask.value) return
  createTask.mutate(
    {
      course_id: courseId.value,
      lesson_id: id.value,
      title: taskForm.title.trim(),
      description: taskForm.description,
      task_type: taskForm.task_type,
      ...(taskForm.max_score === null ? {} : { max_score: taskForm.max_score }),
      ...(taskForm.task_type === 'lab' && labConfig.value ? { lab: labConfig.value } : {}),
    },
    {
      onSuccess: () => {
        message.success('Задание создано')
        showTask.value = false
        Object.assign(taskForm, emptyTaskForm())
      },
      onError: (e) => message.error(errMessage(e)),
    },
  )
}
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
