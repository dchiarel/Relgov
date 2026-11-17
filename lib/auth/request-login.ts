export const LOGIN_MESSAGE = 'Se este e-mail estiver autorizado, você receberá um link de acesso.'
export const MAX_LOGIN_REQUESTS_PER_HOUR = 5

export type RequestLoginDeps = {
  isAllowed: (email: string) => Promise<boolean>
  recentRequests: (email: string) => Promise<number>
  sendLink: (email: string) => Promise<unknown> | unknown
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

/**
 * Responde sempre a mesma mensagem, para não revelar quais e-mails são autorizados.
 */
export function requestLoginWith(deps: RequestLoginDeps) {
  return async (rawEmail: string): Promise<{ message: string }> => {
    const email = normalizeEmail(rawEmail)
    try {
      if (email && (await deps.isAllowed(email)) && (await deps.recentRequests(email)) < MAX_LOGIN_REQUESTS_PER_HOUR) {
        await deps.sendLink(email)
      }
    } catch (err) {
      console.error('Falha ao enviar o link de acesso:', err)
    }
    return { message: LOGIN_MESSAGE }
  }
}
