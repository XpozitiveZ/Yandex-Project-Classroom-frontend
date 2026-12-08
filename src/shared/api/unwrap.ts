export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message)
  }
}

/** Достаёт данные из ответа openapi-fetch или бросает ApiError. */
export function unwrap<T>(res: { data?: T; error?: unknown; response: Response }): T {
  if (res.error !== undefined || !res.response.ok) {
    const e = res.error as { error?: string; message?: string } | undefined
    throw new ApiError(e?.error || e?.message || `Ошибка ${res.response.status}`, res.response.status)
  }
  return res.data as T
}

export function errMessage(error: unknown, fallback = 'Что-то пошло не так') {
  if (error instanceof TypeError) return 'Нет связи с сервером. Проверьте подключение и повторите попытку.'
  return error instanceof Error && error.message ? error.message : fallback
}
