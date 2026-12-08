<template>
  <div class="page">
    <n-spin :show="course.isLoading.value">
      <n-alert v-if="course.isError.value" type="error" title="Курс недоступен">
        {{ errMessage(course.error.value) }}
        <n-button text type="primary" @click="router.push('/courses')">К списку курсов</n-button>
      </n-alert>

      <template v-else-if="course.data.value">
        <n-space justify="space-between" align="start">
          <div>
            <n-h1 style="margin: 0">{{ course.data.value.title }}</n-h1>
            <n-text depth="3">{{ course.data.value.description }}</n-text>
          </div>
          <n-space>
            <n-tag v-if="isTeacher" type="success">Вы учитель</n-tag>
            <n-popconfirm v-if="!isTeacher" @positive-click="handleLeave">
                <template #trigger><n-button :loading="leave.isPending.value" :disabled="offline || savingOffline">Покинуть курс</n-button></template>
              Выйти из курса?
            </n-popconfirm>
            <template v-if="isTeacher">
              <n-button :disabled="offline || removing" @click="openSettings">Настройки</n-button>
              <n-popconfirm @positive-click="handleDelete">
                <template #trigger><n-button type="error" ghost :loading="del.isPending.value" :disabled="deletingDisabled">Удалить</n-button></template>
                Удалить курс со всеми уроками и заданиями?
              </n-popconfirm>
            </template>
          </n-space>
        </n-space>

        <n-space align="center" style="margin-top: 12px">
          <n-switch
            aria-labelledby="offline-course-label"
            :value="saved || savingOffline"
            :loading="checkingOffline || savingOffline || removingOffline"
            :disabled="checkingOffline || savingOffline || removingOffline || removing || (offline && !saved)"
            @update:value="toggleOffline"
          />
          <n-text id="offline-course-label">Сохранять курс офлайн</n-text>
          <n-text v-if="savingOffline" depth="3" role="status">Сохраняем курс…</n-text>
          <n-text v-else-if="saved" depth="3">Курс доступен офлайн</n-text>
        </n-space>

        <n-tabs v-model:value="tab" type="line" style="margin-top: 16px">
          <n-tab-pane name="lessons" tab="Уроки">
            <n-button v-if="isTeacher" type="primary" style="margin-bottom: 12px" :disabled="offline || removing" @click="showLesson = true">
              Добавить урок
            </n-button>
            <n-spin :show="lessons.isLoading.value">
              <n-alert v-if="lessons.isError.value" type="error" title="Не удалось загрузить уроки">
                {{ errMessage(lessons.error.value) }}
              </n-alert>
              <n-empty v-if="lessons.isSuccess.value && !lessons.data.value?.length" description="Уроков пока нет" />
              <n-list v-else-if="lessons.data.value?.length" hoverable clickable bordered>
                <n-list-item
                  v-for="l in lessons.data.value"
                  :key="l.lesson_id"
                  @click="router.push(`/lessons/${l.lesson_id}`)"
                >
                  <n-thing :title="l.title" :description="formatDate(l.created_at)" />
                </n-list-item>
              </n-list>
            </n-spin>
          </n-tab-pane>

          <n-tab-pane v-if="isTeacher" name="students" tab="Студенты">
            <n-space style="margin-bottom: 12px">
              <n-input v-model:value="enrollEmail" :disabled="enroll.isPending.value" placeholder="Email студента" style="width: 260px" />
              <n-button
                type="primary"
                :loading="enroll.isPending.value"
                :disabled="offline || managingStudents || removing || !enrollEmail.trim()"
                @click="handleEnroll"
              >
                Добавить
              </n-button>
              <n-button :loading="invite.isPending.value" :disabled="offline || removing" @click="handleInvite">Создать код приглашения</n-button>
            </n-space>
            <n-alert v-if="inviteCode" type="success" closable style="margin-bottom: 12px" @close="inviteCode = ''">
              Код приглашения: <n-text code>{{ inviteCode }}</n-text>
              <n-button text type="primary" style="margin-left: 8px" @click="copy(inviteCode)">Копировать</n-button>
            </n-alert>
            <n-spin :show="students.isLoading.value">
              <n-alert v-if="students.isError.value" type="error" title="Не удалось загрузить студентов">
                {{ errMessage(students.error.value) }}
              </n-alert>
              <n-empty v-if="students.isSuccess.value && !students.data.value?.length" description="Студентов нет" />
              <n-list v-else-if="students.data.value?.length" bordered>
                <n-list-item v-for="s in students.data.value" :key="s.user_id">
                  <n-thing :title="[s.first_name, s.last_name].filter(Boolean).join(' ') || s.email || s.user_id" :description="s.email" />
                  <template #suffix>
                    <n-popconfirm @positive-click="handleExpel(s.user_id)">
                      <template #trigger>
                        <n-button
                          size="small"
                          type="error"
                          ghost
                          :disabled="offline || managingStudents || removing"
                          :loading="expel.isPending.value && expel.variables.value?.user_id === s.user_id"
                        >Отчислить</n-button>
                      </template>
                      Отчислить студента?
                    </n-popconfirm>
                  </template>
                </n-list-item>
              </n-list>
            </n-spin>
          </n-tab-pane>
        </n-tabs>
      </template>
    </n-spin>

    <n-modal v-model:show="showLesson" :mask-closable="!createLesson.isPending.value" :close-on-esc="!createLesson.isPending.value" :closable="!createLesson.isPending.value" preset="card" title="Новый урок" style="max-width: 560px">
      <n-space vertical>
        <n-input v-model:value="lessonForm.title" :disabled="createLesson.isPending.value" placeholder="Название урока" />
        <n-input v-model:value="lessonForm.content" :disabled="createLesson.isPending.value" type="textarea" :rows="6" placeholder="Содержание" />
        <n-button
          type="primary"
          :loading="createLesson.isPending.value"
          :disabled="offline || !lessonForm.title.trim()"
          @click="handleCreateLesson"
        >
          Создать
        </n-button>
      </n-space>
    </n-modal>

    <n-modal v-model:show="showSettings" :mask-closable="!update.isPending.value" :close-on-esc="!update.isPending.value" :closable="!update.isPending.value" preset="card" title="Настройки курса" style="max-width: 520px">
      <n-space vertical>
        <n-input v-model:value="settings.title" :disabled="update.isPending.value" placeholder="Название" />
        <n-input v-model:value="settings.description" :disabled="update.isPending.value" type="textarea" :rows="3" />
        <n-space align="center"><n-switch v-model:value="settings.public" :disabled="update.isPending.value" /> Публичный (в каталоге)</n-space>
        <n-space align="center"><n-switch v-model:value="settings.visibility" :disabled="update.isPending.value" /> Виден ученикам</n-space>
        <n-button
          type="primary"
          :loading="update.isPending.value"
          :disabled="offline || !settings.title.trim()"
          @click="handleSaveSettings"
        >
          Сохранить
        </n-button>
      </n-space>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { useOfflineStatus } from '@/shared/api/connection'
import { forgetCourse, isCourseSaved, isSavingCourse, offlineRevision, offlineUser, saveCourseOffline } from '@/shared/offline/courses'
import { useRoute, useRouter } from 'vue-router'
import { useMessage } from 'naive-ui'
import { useAuthStore } from '@/shared/auth/store'
import { errMessage } from '@/shared/api/unwrap'
import {
  useCourseQuery,
  useCourseStudentsQuery,
  useEnrollMutation,
  useExpelMutation,
  useCreateInviteMutation,
  useUpdateCourseMutation,
  useDeleteCourseMutation,
  useLeaveCourseMutation,
} from '../queries'
import { useLessonsQuery, useCreateLessonMutation } from '@/features/lessons/queries'

const route = useRoute()
const router = useRouter()
const message = useMessage()
const auth = useAuthStore()

const id = computed(() => route.params.id as string)
const tab = ref('lessons')

const course = useCourseQuery(id)
const offline = useOfflineStatus()
const saved = ref(false)
const checkingOffline = ref(true)
const savingOffline = computed(() => isSavingCourse(id.value))
const removingOffline = ref(false)
let disposed = false
onScopeDispose(() => { disposed = true })
watch([id, offlineRevision, offlineUser], async ([courseId, , user], _, onCleanup) => {
  let cancelled = false
  onCleanup(() => { cancelled = true })
  const enabled = await isCourseSaved(user, courseId).catch(() => false)
  if (!cancelled) {
    saved.value = enabled
    checkingOffline.value = false
  }
}, { immediate: true })

async function toggleOffline(enabled: boolean) {
  if (savingOffline.value || removingOffline.value || removing.value || enabled === saved.value || (enabled && offline.value)) return
  removingOffline.value = !enabled
  try {
    if (enabled) await saveCourseOffline(id.value)
    else await forgetCourse(offlineUser(), id.value)
    if (!disposed) saved.value = enabled
  } catch (error) {
    if (!disposed) message.error(errMessage(error, 'Не удалось изменить сохранение курса'))
  } finally {
    removingOffline.value = false
  }
}
const isTeacher = computed(() => !!auth.user && course.data.value?.teacher_id === auth.user.user_id)
const lessons = useLessonsQuery(id)
const students = useCourseStudentsQuery(id, computed(() => isTeacher.value && tab.value === 'students'))

const enroll = useEnrollMutation()
const expel = useExpelMutation()
const invite = useCreateInviteMutation()
const update = useUpdateCourseMutation()
const del = useDeleteCourseMutation()
const leave = useLeaveCourseMutation()
const createLesson = useCreateLessonMutation()
const removing = computed(() => del.isPending.value || leave.isPending.value)
const managingStudents = computed(() => enroll.isPending.value || expel.isPending.value)
const deletingDisabled = computed(() => offline.value || savingOffline.value || update.isPending.value ||
  createLesson.isPending.value || managingStudents.value || invite.isPending.value)

const enrollEmail = ref('')
const inviteCode = ref('')
const showLesson = ref(false)
const showSettings = ref(false)
const lessonForm = reactive({ title: '', content: '' })
const settings = reactive({ title: '', description: '', public: false, visibility: true })

const formatDate = (d?: string) => (d ? new Date(d).toLocaleDateString('ru-RU') : '')

const handleEnroll = () => {
  const email = enrollEmail.value.trim()
  if (offline.value || managingStudents.value || removing.value || !email) return
  enroll.mutate({ course_id: id.value, email }, {
    onSuccess: () => {
      message.success('Студент добавлен')
      enrollEmail.value = ''
    },
    onError: (e) => message.error(errMessage(e, 'Не удалось добавить студента')),
  })
}

const handleExpel = (userId?: string) => {
  if (offline.value || managingStudents.value || removing.value || !userId) return
  expel.mutate({ course_id: id.value, user_id: userId }, { onError: (e) => message.error(errMessage(e)) })
}

const handleInvite = () => {
  if (offline.value || invite.isPending.value || removing.value) return
  invite.mutate(
    { course_id: id.value },
    { onSuccess: (c) => (inviteCode.value = c ?? ''), onError: (e) => message.error(errMessage(e)) },
  )
}

const copy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    message.success('Скопировано')
  } catch {
    message.warning('Не удалось скопировать')
  }
}

const handleCreateLesson = () => {
  const title = lessonForm.title.trim()
  if (offline.value || createLesson.isPending.value || removing.value || !title) return
  createLesson.mutate(
    { course_id: id.value, title, content: lessonForm.content },
    {
      onSuccess: () => {
        message.success('Урок создан')
        showLesson.value = false
        Object.assign(lessonForm, { title: '', content: '' })
      },
      onError: (e) => message.error(errMessage(e)),
    },
  )
}

const openSettings = () => {
  const c = course.data.value
  if (!c) return
  Object.assign(settings, {
    title: c.title ?? '',
    description: c.description ?? '',
    public: !!c.public,
    visibility: c.visibility ?? true,
  })
  showSettings.value = true
}

const handleSaveSettings = () => {
  const title = settings.title.trim()
  if (offline.value || update.isPending.value || removing.value || !title) return
  update.mutate(
    { course_id: id.value, ...settings, title },
    {
      onSuccess: () => {
        message.success('Сохранено')
        showSettings.value = false
      },
      onError: (e) => message.error(errMessage(e)),
    },
  )
}

const handleDelete = () => {
  if (removing.value || deletingDisabled.value) return
  del.mutate(id.value, {
    onSuccess: () => {
      message.success('Курс удалён')
      router.replace('/courses')
    },
    onError: (e) => message.error(errMessage(e)),
  })
}

const handleLeave = () => {
  if (offline.value || removing.value || savingOffline.value) return
  leave.mutate(id.value, {
    onSuccess: () => router.replace('/courses'),
    onError: (e) => message.error(errMessage(e)),
  })
}
</script>

<style scoped>
.page {
  padding: 24px;
  max-width: 1000px;
  margin: 0 auto;
}
</style>
