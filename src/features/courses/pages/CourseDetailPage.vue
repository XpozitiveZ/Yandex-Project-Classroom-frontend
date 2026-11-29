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
              <template #trigger><n-button>Покинуть курс</n-button></template>
              Выйти из курса?
            </n-popconfirm>
            <template v-if="isTeacher">
              <n-button @click="openSettings">Настройки</n-button>
              <n-popconfirm @positive-click="handleDelete">
                <template #trigger><n-button type="error" ghost>Удалить</n-button></template>
                Удалить курс со всеми уроками и заданиями?
              </n-popconfirm>
            </template>
          </n-space>
        </n-space>

        <n-space align="center" style="margin-top: 12px">
          <n-tag v-if="saved" type="success">Доступно офлайн</n-tag>
          <n-button :disabled="!online" :loading="downloading" @click="saveOffline">
            {{ downloading ? progressLabel : saved ? 'Обновить офлайн-копию' : 'Скачать курс' }}
          </n-button>
          <n-button v-if="saved" :disabled="downloading" @click="removeOffline">Удалить копию</n-button>
        </n-space>

        <n-tabs v-model:value="tab" type="line" style="margin-top: 16px">
          <n-tab-pane name="lessons" tab="Уроки">
            <n-button v-if="isTeacher" type="primary" style="margin-bottom: 12px" @click="showLesson = true">
              Добавить урок
            </n-button>
            <n-spin :show="lessons.isLoading.value">
              <n-empty v-if="!lessons.isLoading.value && !lessons.data.value?.length" description="Уроков пока нет" />
              <n-list v-else hoverable clickable bordered>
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
              <n-input v-model:value="enrollEmail" placeholder="Email студента" style="width: 260px" />
              <n-button
                type="primary"
                :loading="enroll.isPending.value"
                :disabled="!enrollEmail.trim()"
                @click="handleEnroll"
              >
                Добавить
              </n-button>
              <n-button :loading="invite.isPending.value" @click="handleInvite">Создать код приглашения</n-button>
            </n-space>
            <n-alert v-if="inviteCode" type="success" closable style="margin-bottom: 12px" @close="inviteCode = ''">
              Код приглашения: <n-text code>{{ inviteCode }}</n-text>
              <n-button text type="primary" style="margin-left: 8px" @click="copy(inviteCode)">Копировать</n-button>
            </n-alert>
            <n-spin :show="students.isLoading.value">
              <n-empty
                v-if="!students.isLoading.value && !students.data.value?.students?.length"
                description="Студентов нет"
              />
              <n-list v-else bordered>
                <n-list-item v-for="s in students.data.value?.students" :key="s.user_id">
                  <n-thing :title="`${s.first_name} ${s.last_name}`" :description="s.email" />
                  <template #suffix>
                    <n-popconfirm @positive-click="handleExpel(s.user_id!)">
                      <template #trigger><n-button size="small" type="error" ghost>Отчислить</n-button></template>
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

    <n-modal v-model:show="showLesson" preset="card" title="Новый урок" style="max-width: 560px">
      <n-space vertical>
        <n-input v-model:value="lessonForm.title" placeholder="Название урока" />
        <n-input v-model:value="lessonForm.content" type="textarea" :rows="6" placeholder="Содержание" />
        <n-button
          type="primary"
          :loading="createLesson.isPending.value"
          :disabled="!lessonForm.title.trim()"
          @click="handleCreateLesson"
        >
          Создать
        </n-button>
      </n-space>
    </n-modal>

    <n-modal v-model:show="showSettings" preset="card" title="Настройки курса" style="max-width: 520px">
      <n-space vertical>
        <n-input v-model:value="settings.title" placeholder="Название" />
        <n-input v-model:value="settings.description" type="textarea" :rows="3" />
        <n-space align="center"><n-switch v-model:value="settings.public" /> Публичный (в каталоге)</n-space>
        <n-space align="center"><n-switch v-model:value="settings.visibility" /> Виден ученикам</n-space>
        <n-button
          type="primary"
          :loading="update.isPending.value"
          :disabled="!settings.title.trim()"
          @click="handleSaveSettings"
        >
          Сохранить
        </n-button>
      </n-space>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useOnline } from '@vueuse/core'
import { downloadCourse, forgetCourse, offlineRevision, offlineUser, savedCourses } from '@/shared/offline/courses'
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
const me = useAuthStore().user

const id = computed(() => route.params.id as string)
const tab = ref('lessons')

const course = useCourseQuery(id)
const online = useOnline()
const saved = ref(false)
const downloading = ref(false)
const progressLabel = ref('Загрузка…')
watch([id, offlineRevision, offlineUser], async ([courseId, , user], _, onCleanup) => {
  let cancelled = false
  onCleanup(() => { cancelled = true })
  const copies = await savedCourses(user).catch(() => [])
  if (!cancelled) saved.value = copies.some(copy => copy.course.course_id === courseId)
}, { immediate: true })

async function saveOffline() {
  downloading.value = true
  progressLabel.value = 'Загрузка…'
  try {
    await downloadCourse(id.value, (done, total) => { progressLabel.value = `Уроки: ${done}/${total}` })
    message.success('Курс доступен офлайн')
  } catch (error) {
    message.error(errMessage(error))
  } finally {
    downloading.value = false
  }
}

async function removeOffline() {
  try {
    await forgetCourse(offlineUser(), id.value)
  } catch (error) {
    message.error(errMessage(error))
  }
}
const isTeacher = computed(() => !!me && course.data.value?.teacher_id === me.user_id)
const lessons = useLessonsQuery(id)
const students = useCourseStudentsQuery(id, isTeacher)

const enroll = useEnrollMutation(id)
const expel = useExpelMutation(id)
const invite = useCreateInviteMutation()
const update = useUpdateCourseMutation()
const del = useDeleteCourseMutation()
const leave = useLeaveCourseMutation()
const createLesson = useCreateLessonMutation()

const enrollEmail = ref('')
const inviteCode = ref('')
const showLesson = ref(false)
const showSettings = ref(false)
const lessonForm = reactive({ title: '', content: '' })
const settings = reactive({ title: '', description: '', public: false, visibility: true })

const formatDate = (d?: string) => (d ? new Date(d).toLocaleDateString('ru-RU') : '')

const handleEnroll = () =>
  enroll.mutate(enrollEmail.value.trim(), {
    onSuccess: () => {
      message.success('Студент добавлен')
      enrollEmail.value = ''
    },
    onError: (e) => message.error(errMessage(e, 'Не удалось добавить студента')),
  })

const handleExpel = (userId: string) =>
  expel.mutate(userId, { onError: (e) => message.error(errMessage(e)) })

const handleInvite = () =>
  invite.mutate(
    { course_id: id.value },
    { onSuccess: (c) => (inviteCode.value = c ?? ''), onError: (e) => message.error(errMessage(e)) },
  )

const copy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    message.success('Скопировано')
  } catch {
    message.warning('Не удалось скопировать')
  }
}

const handleCreateLesson = () =>
  createLesson.mutate(
    { course_id: id.value, title: lessonForm.title.trim(), content: lessonForm.content },
    {
      onSuccess: () => {
        message.success('Урок создан')
        showLesson.value = false
        Object.assign(lessonForm, { title: '', content: '' })
      },
      onError: (e) => message.error(errMessage(e)),
    },
  )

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

const handleSaveSettings = () =>
  update.mutate(
    { course_id: id.value, ...settings, title: settings.title.trim() },
    {
      onSuccess: () => {
        message.success('Сохранено')
        showSettings.value = false
      },
      onError: (e) => message.error(errMessage(e)),
    },
  )

const handleDelete = () =>
  del.mutate(id.value, {
    onSuccess: () => {
      message.success('Курс удалён')
      router.replace('/courses')
    },
    onError: (e) => message.error(errMessage(e)),
  })

const handleLeave = () =>
  leave.mutate(id.value, {
    onSuccess: () => router.replace('/courses'),
    onError: (e) => message.error(errMessage(e)),
  })
</script>

<style scoped>
.page {
  padding: 24px;
  max-width: 1000px;
  margin: 0 auto;
}
</style>
