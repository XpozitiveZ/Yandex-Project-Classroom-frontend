<template>
  <div class="page">
    <n-spin :show="task.isLoading.value">
      <n-alert v-if="task.isError.value" type="error" title="Задание недоступно">
        {{ errMessage(task.error.value) }}
      </n-alert>

      <template v-else-if="task.data.value">
        <n-button text @click="router.push(`/lessons/${task.data.value.lesson_id}`)">← К уроку</n-button>
        <n-space justify="space-between" align="start" style="margin-top: 8px">
          <n-h1 style="margin: 0">{{ task.data.value.title }}</n-h1>
          <n-space v-if="isTeacher">
            <n-button @click="openEdit">Редактировать</n-button>
            <n-popconfirm @positive-click="handleDelete">
              <template #trigger><n-button type="error" ghost>Удалить</n-button></template>
              Удалить задание?
            </n-popconfirm>
          </n-space>
        </n-space>

        <n-card style="margin-top: 16px">
          <div class="content">{{ task.data.value.description || 'Без описания' }}</div>
        </n-card>

        <n-card v-if="course.isSuccess.value && !isTeacher" style="margin-top: 16px">
          <n-space align="center" justify="space-between">
            <n-tag :type="completed ? 'success' : 'default'">{{ completed ? 'Выполнено' : 'Не выполнено' }}</n-tag>
            <n-button
              type="primary"
              :loading="change.isPending.value"
              :disabled="!myTasks.isSuccess.value"
              @click="toggle"
            >
              {{ completed ? 'Отметить невыполненным' : 'Отметить выполненным' }}
            </n-button>
          </n-space>
        </n-card>

        <template v-if="isTeacher">
          <n-h2 style="margin-top: 24px">Статусы студентов</n-h2>
          <n-spin :show="statuses.isLoading.value">
            <n-empty v-if="!statuses.isLoading.value && !statuses.data.value?.length" description="Нет данных" />
            <n-list v-else bordered>
              <n-list-item v-for="s in statuses.data.value" :key="s.student_id">
                <n-thing :title="studentName(s.student_id)" />
                <template #suffix>
                  <n-tag :type="s.completed ? 'success' : 'default'" size="small">
                    {{ s.completed ? 'Выполнено' : 'Не выполнено' }}
                  </n-tag>
                </template>
              </n-list-item>
            </n-list>
          </n-spin>
        </template>
      </template>
    </n-spin>

    <n-modal v-model:show="showEdit" preset="card" title="Редактировать задание" style="max-width: 560px">
      <n-space vertical>
        <n-input v-model:value="editForm.title" placeholder="Название" />
        <n-input v-model:value="editForm.description" type="textarea" :rows="6" />
        <n-button type="primary" :loading="update.isPending.value" :disabled="!editForm.title.trim()" @click="handleSave">
          Сохранить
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
import { useCourseQuery, useCourseStudentsQuery } from '@/features/courses/queries'
import {
  useTaskQuery,
  useTasksQuery,
  useStudentStatusesQuery,
  useChangeStatusMutation,
  useUpdateTaskMutation,
  useDeleteTaskMutation,
} from '../queries'

const route = useRoute()
const router = useRouter()
const message = useMessage()
const me = useAuthStore().user

const id = computed(() => route.params.id as string)
const task = useTaskQuery(id)
const courseId = computed(() => task.data.value?.course_id ?? '')
const course = useCourseQuery(courseId)
const isTeacher = computed(() => !!me && course.data.value?.teacher_id === me.user_id)

// Для студента статус берём из списка его заданий (отдельного эндпоинта нет)
const lessonId = computed(() => task.data.value?.lesson_id)
const studentView = computed(() => course.isSuccess.value && !isTeacher.value)
const myTasks = useTasksQuery(courseId, lessonId, isTeacher, studentView)
const completed = computed(() => !!myTasks.data.value?.find((t) => t.task_id === id.value)?.completed)

const statuses = useStudentStatusesQuery(id, isTeacher)
const students = useCourseStudentsQuery(courseId, isTeacher)
const studentName = (sid?: string) => {
  const s = students.data.value?.students?.find((x) => x.user_id === sid)
  return s ? `${s.first_name} ${s.last_name} (${s.email})` : (sid ?? '')
}

const change = useChangeStatusMutation()
const update = useUpdateTaskMutation()
const del = useDeleteTaskMutation()

const showEdit = ref(false)
const editForm = reactive({ title: '', description: '' })

const toggle = () =>
  change.mutate(
    { task_id: id.value, completed: !completed.value },
    { onError: (e) => message.error(errMessage(e)) },
  )

const openEdit = () => {
  editForm.title = task.data.value?.title ?? ''
  editForm.description = task.data.value?.description ?? ''
  showEdit.value = true
}

const handleSave = () =>
  update.mutate(
    { task_id: id.value, title: editForm.title.trim(), description: editForm.description },
    {
      onSuccess: () => {
        message.success('Сохранено')
        showEdit.value = false
      },
      onError: (e) => message.error(errMessage(e)),
    },
  )

const handleDelete = () => {
  const lid = task.data.value?.lesson_id
  del.mutate(id.value, {
    onSuccess: () => {
      message.success('Задание удалено')
      router.replace(lid ? `/lessons/${lid}` : '/courses')
    },
    onError: (e) => message.error(errMessage(e)),
  })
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
