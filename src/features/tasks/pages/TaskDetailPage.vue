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
            <n-button :disabled="offline || del.isPending.value" @click="openEdit">Редактировать</n-button>
            <n-popconfirm @positive-click="handleDelete">
              <template #trigger><n-button type="error" ghost :loading="del.isPending.value" :disabled="offline || update.isPending.value || review.isPending.value || grade.isPending.value">Удалить</n-button></template>
              Удалить задание?
            </n-popconfirm>
          </n-space>
        </n-space>

        <n-card style="margin-top: 16px">
          <div class="content">{{ task.data.value.description || 'Без описания' }}</div>
        </n-card>

        <n-alert v-if="course.isError.value || myTasks.isError.value" type="error" title="Не удалось загрузить данные курса или статус задания" style="margin-top: 16px">
          {{ errMessage(course.error.value ?? myTasks.error.value) }}
          <n-button v-if="myTasks.isError.value" text type="primary" @click="myTasks.refetch()">Повторить</n-button>
        </n-alert>
        <lab-task-panel v-if="isLabTask && course.isSuccess.value" :task-id="id" :course-id="courseId" :is-teacher="isTeacher"
          :completed="completed" :score="myTask?.score" :max-score="myTask?.max_score ?? task.data.value.max_score"
          :student-name="studentName" :disabled="del.isPending.value" />
        <n-card v-else-if="studentView && !isLabTask" style="margin-top: 16px">
          <n-spin :show="myTasks.isLoading.value">
            <n-space v-if="myTask && isTextTask" vertical>
              <n-tag :type="mySubmissionTag.type">{{ mySubmissionTag.label }}</n-tag>
              <form v-if="canEditAnswer" @submit.prevent="sendAnswer">
                <n-form-item
                  label="Ваш ответ"
                  :validation-status="answerTooLong ? 'error' : undefined"
                  :feedback="answerTooLong ? `Сократите ответ до ${answerLimit} символов` : undefined"
                >
                  <n-input
                    v-model:value="answerText"
                    type="textarea"
                    :rows="6"
                    :input-props="{ 'aria-label': 'Ваш ответ' }"
                    :disabled="submit.isPending.value"
                  />
                </n-form-item>
                <n-space align="center">
                  <n-button attr-type="submit" type="primary" :loading="submit.isPending.value" :disabled="!canSubmit">
                    {{ myTask.submission_status === 'returned' ? 'Сдать повторно' : 'Сдать' }}
                  </n-button>
                  <n-text v-if="offline" depth="3">Для сдачи нужна связь с сервером</n-text>
                </n-space>
              </form>
              <div v-else-if="myTask.answer_text" class="content">{{ myTask.answer_text }}</div>
            </n-space>
            <n-space v-else-if="myTask" align="center" justify="space-between">
              <n-tag :type="completed ? 'success' : 'default'">{{ completed ? 'Выполнено' : 'Не выполнено' }}</n-tag>
              <n-text v-if="myTask.max_score !== undefined">{{ scoreLabel(myTask.score, myTask.max_score) }}</n-text>
              <n-button type="primary" :loading="change.isPending.value" @click="toggle">
                {{ completed ? 'Отметить невыполненным' : 'Отметить выполненным' }}
              </n-button>
            </n-space>
            <n-text v-else-if="myTasks.isSuccess.value" depth="3">Статус этого задания недоступен</n-text>
          </n-spin>
        </n-card>

        <template v-if="isTeacher">
          <n-h2 style="margin-top: 24px">{{ isLabTask ? 'Итоговые оценки' : isTextTask ? 'Ответы студентов' : 'Статусы студентов' }}</n-h2>
          <n-spin :show="statuses.isLoading.value">
            <n-alert v-if="statuses.isError.value" type="error" title="Не удалось загрузить статусы">
              {{ errMessage(statuses.error.value) }}
              <n-button text type="primary" @click="statuses.refetch()">Повторить</n-button>
            </n-alert>
            <n-empty v-if="statuses.isSuccess.value && !statuses.data.value?.length" description="Нет данных" />
            <n-list v-else-if="statuses.data.value?.length" bordered>
              <n-list-item v-for="s in statuses.data.value" :key="s.student_id">
                <n-thing v-if="isTextTask" :title="studentName(s.student_id)">
                  <n-space vertical>
                    <n-tag size="small" :type="submissionTag(s.submission_status).type">
                      {{ submissionTag(s.submission_status).label }}
                    </n-tag>
                    <div v-if="s.answer_text" class="content">{{ s.answer_text }}</div>
                    <n-space v-if="s.submission_status === 'submitted' && s.submission_version">
                      <n-button
                        size="small"
                        type="success"
                        :disabled="!canReview"
                        :loading="isReviewing(s.student_id, true)"
                        @click="reviewAnswer(s, true)"
                      >Принять</n-button>
                      <n-button
                        size="small"
                        :disabled="!canReview"
                        :loading="isReviewing(s.student_id, false)"
                        @click="reviewAnswer(s, false)"
                      >Вернуть на доработку</n-button>
                    </n-space>
                  </n-space>
                </n-thing>
                <n-thing v-else :title="studentName(s.student_id)" />
                <template #suffix>
                  <n-space v-if="!isTextTask || gradeLimit(s) !== undefined" align="center" size="small">
                    <n-tag v-if="!isTextTask" :type="s.completed ? 'success' : 'default'" size="small">
                      {{ s.completed ? 'Выполнено' : 'Не выполнено' }}
                    </n-tag>
                    <template v-if="gradeLimit(s) !== undefined">
                      <n-text>{{ scoreLabel(s.score, gradeLimit(s)) }}</n-text>
                      <n-button size="small" :disabled="offline || grade.isPending.value || del.isPending.value" @click="openGrade(s)">
                        {{ s.score === undefined ? 'Выставить оценку' : 'Изменить оценку' }}
                      </n-button>
                    </template>
                  </n-space>
                </template>
              </n-list-item>
            </n-list>
          </n-spin>
        </template>
      </template>
    </n-spin>

    <n-modal v-model:show="showEdit" :mask-closable="!update.isPending.value" :close-on-esc="!update.isPending.value" :closable="!update.isPending.value" preset="card" title="Редактировать задание" style="max-width: 560px">
      <n-space vertical>
        <n-input v-model:value="editForm.title" :disabled="update.isPending.value" placeholder="Название" />
        <n-input v-model:value="editForm.description" :disabled="update.isPending.value" type="textarea" :rows="6" />
        <n-form-item label="Максимальный балл" :show-feedback="false">
          <n-input-number v-model:value="editForm.max_score" :input-props="{ 'aria-label': 'Максимальный балл' }" :min="1" :max="maxTaskScore"
            :validator="Number.isInteger" :disabled="update.isPending.value" />
        </n-form-item>
        <n-button type="primary" :loading="update.isPending.value" :disabled="offline || !editForm.title.trim()" @click="handleSave">
          Сохранить
        </n-button>
      </n-space>
    </n-modal>
    <n-modal v-model:show="showGrade" :mask-closable="!grade.isPending.value" :close-on-esc="!grade.isPending.value" :closable="!grade.isPending.value"
      preset="card" title="Оценка студента" style="max-width: 460px">
      <form @submit.prevent="saveGrade">
        <n-space vertical>
          <n-text strong>{{ studentName(gradeForm.student_id) }}</n-text>
          <n-form-item :label="`Баллы от 0 до ${gradeForm.limit}`" :show-feedback="false">
            <n-input-number v-model:value="gradeForm.score" :input-props="{ 'aria-label': 'Баллы студента' }" :min="0" :max="gradeForm.limit"
              :validator="Number.isInteger" :disabled="grade.isPending.value" />
          </n-form-item>
          <n-checkbox v-model:checked="gradeForm.completed" :disabled="grade.isPending.value">Задание выполнено</n-checkbox>
          <n-button type="primary" attr-type="submit" :loading="grade.isPending.value" :disabled="!canSaveGrade">Сохранить оценку</n-button>
        </n-space>
      </form>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useOfflineStatus } from '@/shared/api/connection'
import { useMessage } from 'naive-ui'
import { useAuthStore } from '@/shared/auth/store'
import { ApiError, errMessage } from '@/shared/api/unwrap'
import { useCourseQuery, useCourseStudentsQuery } from '@/features/courses/queries'
import { isCheckboxTask, maxTaskScore, scoreLabel, submissionTag } from '../model'
import LabTaskPanel from '../components/LabTaskPanel.vue'
import {
  useTaskQuery,
  useTasksQuery,
  useStudentStatusesQuery,
  useChangeStatusMutation,
  useSubmitTaskMutation,
  useReviewTaskMutation,
  useGradeTaskMutation,
  useUpdateTaskMutation,
  useDeleteTaskMutation,
  type TaskStatus,
} from '../queries'

const route = useRoute()
const router = useRouter()
const message = useMessage()
const auth = useAuthStore()
const offline = useOfflineStatus()

const id = computed(() => route.params.id as string)
const task = useTaskQuery(id)
const courseId = computed(() => task.data.value?.course_id ?? '')
const course = useCourseQuery(courseId)
const isTeacher = computed(() => !!auth.user && course.data.value?.teacher_id === auth.user.user_id)

// Для студента статус берём из списка его заданий (отдельного эндпоинта нет)
const lessonId = computed(() => task.data.value?.lesson_id)
const studentView = computed(() => course.isSuccess.value && !isTeacher.value)
const myTasks = useTasksQuery(courseId, lessonId, isTeacher, studentView)
const myTask = computed(() => myTasks.data.value?.find(t => t.task_id === id.value))
const completed = computed(() => myTask.value?.completed === true)
const taskType = computed(() => myTask.value?.task_type ?? task.data.value?.task_type)
const isTextTask = computed(() => taskType.value === 'text')
const isLabTask = computed(() => taskType.value === 'lab')

const statuses = useStudentStatusesQuery(id, courseId, isTeacher)
const students = useCourseStudentsQuery(courseId, isTeacher)
const studentsById = computed(() => new Map(students.data.value?.map(student => [student.user_id, student])))
const studentName = (id: string) => {
  const student = studentsById.value.get(id)
  const name = [student?.first_name, student?.last_name].filter(Boolean).join(' ')
  return name && student?.email ? `${name} (${student.email})` : name || student?.email || id
}

const change = useChangeStatusMutation()
const submit = useSubmitTaskMutation()
const review = useReviewTaskMutation()
const update = useUpdateTaskMutation()
const del = useDeleteTaskMutation()
const grade = useGradeTaskMutation()

const showEdit = ref(false)
const editForm = reactive({ title: '', description: '', max_score: null as number | null })
const showGrade = ref(false)
const gradeForm = reactive({ student_id: '', score: null as number | null, completed: false, limit: 0 })
const gradeLimit = (status: TaskStatus) => status.max_score ?? task.data.value?.max_score
const canSaveGrade = computed(() => isTeacher.value && !offline.value && !grade.isPending.value && !del.isPending.value &&
  gradeForm.score !== null && Number.isInteger(gradeForm.score) && gradeForm.score >= 0 && gradeForm.score <= gradeForm.limit)
const answerDraft = ref<string | null>(null)
const answerText = computed({
  get: () => answerDraft.value ?? myTask.value?.answer_text ?? '',
  set: (value: string) => { answerDraft.value = value },
})
const answerLimit = 10_000
const answerTooLong = computed(() => [...answerText.value].length > answerLimit)
const mySubmissionTag = computed(() => submissionTag(myTask.value?.submission_status))
const canEditAnswer = computed(() => !!myTask.value &&
  (!myTask.value.submission_status || myTask.value.submission_status === 'returned'))
const canSubmit = computed(() => !offline.value && canEditAnswer.value && myTasks.isSuccess.value &&
  !myTasks.isFetching.value && !submit.isPending.value && !!answerText.value.trim() && !answerTooLong.value)
const canReview = computed(() => !offline.value && statuses.isSuccess.value && !statuses.isFetching.value &&
  !review.isPending.value && !del.isPending.value)

const showSubmissionError = (error: unknown) => {
  message.error(error instanceof ApiError && error.status === 409
    ? 'Статус ответа изменился. Проверьте текущее состояние задания.'
    : errMessage(error))
}

const sendAnswer = () => {
  if (!isTextTask.value || !canSubmit.value) return
  submit.mutate({ courseId: courseId.value, task_id: id.value, answer_text: answerText.value }, {
    onSuccess: () => {
      answerDraft.value = null
      message.success('Ответ сдан')
    },
    onError: showSubmissionError,
  })
}

const isReviewing = (studentId: string, accepted: boolean) => review.isPending.value &&
  review.variables.value?.student_id === studentId && review.variables.value?.accepted === accepted

const reviewAnswer = (status: TaskStatus, accepted: boolean) => {
  if (!isTextTask.value || !canReview.value || status.submission_status !== 'submitted' || !status.submission_version) return
  review.mutate({ courseId: courseId.value, task_id: id.value, student_id: status.student_id, submission_version: status.submission_version, accepted }, {
    onSuccess: () => message.success(accepted ? 'Ответ принят' : 'Ответ возвращён на доработку'),
    onError: showSubmissionError,
  })
}

const toggle = () => {
  if (!myTask.value || !isCheckboxTask(taskType.value) || change.isPending.value) return
  change.mutate(
    { task_id: id.value, completed: !completed.value },
    { onError: (e) => message.error(errMessage(e)) },
  )
}

const openEdit = () => {
  editForm.title = task.data.value?.title ?? ''
  editForm.description = task.data.value?.description ?? ''
  editForm.max_score = task.data.value?.max_score ?? null
  showEdit.value = true
}

const handleSave = () => {
  const title = editForm.title.trim()
  if (offline.value || update.isPending.value || del.isPending.value || !title) return
  update.mutate(
    { courseId: courseId.value, task_id: id.value, title, description: editForm.description,
      ...(editForm.max_score === null ? {} : { max_score: editForm.max_score }) },
    {
      onSuccess: () => {
        message.success('Сохранено')
        showEdit.value = false
      },
      onError: (e) => message.error(e instanceof ApiError && e.status === 409
        ? 'Максимальный балл ниже уже выставленной оценки' : errMessage(e)),
    },
  )
}

const openGrade = (status: TaskStatus) => {
  const limit = gradeLimit(status)
  if (limit === undefined || !isTeacher.value || offline.value || grade.isPending.value) return
  Object.assign(gradeForm, { student_id: status.student_id, score: status.score ?? null, completed: status.completed, limit })
  showGrade.value = true
}

const saveGrade = () => {
  const { student_id, score, completed } = gradeForm
  if (!canSaveGrade.value || score === null || !student_id) return
  grade.mutate({ courseId: courseId.value, task_id: id.value, student_id, score, completed }, {
    onSuccess: () => {
      showGrade.value = false
      message.success('Оценка сохранена')
    },
    onError: (error) => message.error(errMessage(error)),
  })
}

const handleDelete = () => {
  if (offline.value || del.isPending.value || update.isPending.value || review.isPending.value || grade.isPending.value) return
  const lid = task.data.value?.lesson_id
  del.mutate({ courseId: courseId.value, taskId: id.value }, {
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
  overflow-wrap: anywhere;
}
</style>
