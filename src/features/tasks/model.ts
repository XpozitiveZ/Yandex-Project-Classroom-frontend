import type { components } from '@/shared/api/types.gen'

type Schemas = components['schemas']
type StudentTask = Schemas['StudentTask']
export type CreateTaskType = NonNullable<Schemas['CreateTaskRequest']['task_type']>
export type TaskType = StudentTask['task_type'] | 'text'
export const isCheckboxTask = (type: TaskType | undefined) => !type || type === 'checkbox'

// В сохранённых курсах могут быть текстовые задания из предыдущего контракта.
export type TextSubmission = { submission_status?: keyof typeof submissionStatuses; answer_text?: string }
export type TaskListItem = Omit<StudentTask, 'completed' | 'task_type'> &
  TextSubmission & { completed?: boolean; task_type?: TaskType }

export const maxTaskScore = 2_147_483_647

export function scoreLabel(score?: number, maxScore?: number) {
  if (score === undefined) return 'Оценка не выставлена'
  return maxScore === undefined ? String(score) : `${score} / ${maxScore}`
}

const submissionStatuses = {
  submitted: { label: 'Сдано, на проверке', type: 'info' },
  returned: { label: 'На доработке', type: 'warning' },
  accepted: { label: 'Принято', type: 'success' },
} as const

export function submissionTag(status: TextSubmission['submission_status']) {
  return status ? submissionStatuses[status] : { label: 'Не сдано', type: 'default' } as const
}
