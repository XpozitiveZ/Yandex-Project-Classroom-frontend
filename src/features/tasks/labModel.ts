import type { components } from '@/shared/api/types.gen'

type Schemas = components['schemas']
export type LabConfig = Schemas['LabConfig']
export type LabDetails = Schemas['LabDetails']
export type LabAttempt = Schemas['LabAttempt']
export const defaultLabTimeout = 900
export const labTemplateTitles: Record<LabConfig['template'], string> = { 'virtual-machines': 'Virtual Machines' }
export const labNetworks: Record<NonNullable<LabConfig['network']>, string> = {
  isolated: 'Изолированная сеть',
  nat: 'NAT с исходящим доступом',
}

const attemptStatuses = {
  queued: { label: 'В очереди', type: 'info' },
  running: { label: 'Проверяется', type: 'info' },
  passed: { label: 'Проверка завершена', type: 'success' },
  failed: { label: 'Проверка не пройдена', type: 'warning' },
  error: { label: 'Техническая ошибка', type: 'error' },
} as const

export const attemptStatusOptions = Object.entries(attemptStatuses).map(([value, { label }]) => ({ value, label }))

const phases = { loading: 'Загрузка решения', starting: 'Запуск решения', checking: 'Проверка решения' } as const
const verdicts = {
  OK: { label: 'OK · Проверка завершена', type: 'success' },
  RE: { label: 'RE · Ошибка выполнения', type: 'error' },
  TL: { label: 'TL · Превышен лимит времени', type: 'warning' },
} as const
const reasons: Record<string, string> = {
  START_FAILED: 'Ошибка запуска решения через make start',
  TIME_LIMIT: 'Исчерпан лимит времени попытки',
  FETCH_FAILED: 'Не удалось загрузить репозиторий',
  CHECKER_ERROR: 'Ошибка проверяющего скрипта',
  INFRA_ERROR: 'Техническая ошибка стенда',
  CLEANUP_FAILED: 'Не удалось очистить стенд после проверки',
  INTERRUPTED: 'Проверка прервана',
}

export function attemptTag(attempt: LabAttempt) {
  if (attempt.status === 'running' && attempt.phase) return { label: phases[attempt.phase], type: 'info' } as const
  if (attempt.verdict) return verdicts[attempt.verdict]
  return attemptStatuses[attempt.status] ?? { label: 'Статус неизвестен', type: 'default' } as const
}

export const reasonLabel = (reason: string) => reasons[reason] ?? reason

const provisioningStatuses = {
  not_prepared: { label: 'ВМ не подготовлена', type: 'default' },
  preparing: { label: 'ВМ готовится', type: 'info' },
  worker_ready: { label: 'Worker готов', type: 'info' },
  checker_ready: { label: 'Checker готов', type: 'info' },
  ready: { label: 'ВМ подготовлена', type: 'success' },
  error: { label: 'ВМ не работает', type: 'error' },
} as const

export function provisioningTag(status: LabDetails['provisioning_status'] | undefined, teacher: boolean) {
  if (!status) return { label: 'Состояние ВМ неизвестно', type: 'default' } as const
  return provisioningStatuses[teacher || status === 'ready' || status === 'error' ? status : 'not_prepared']
}

export const hasActiveAttempt = (attempts?: LabAttempt[]) =>
  attempts?.some(attempt => attempt.status === 'queued' || attempt.status === 'running') ?? false

export function attemptTestProgress(attempt: LabAttempt) {
  const { status, phase, test_number, test_total } = attempt
  if (status !== 'running' || phase !== 'checking' || test_number === undefined || test_total === undefined ||
    test_number < 1 || test_number > test_total) return undefined
  return Math.floor((test_number - 1) * 100 / test_total)
}

export function githubRepository(value: string) {
  return value.length <= 2048 && /^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+\/?$/.test(value)
    ? value : undefined
}
