import { expect, test, vi } from 'vitest'
import { requestLoginWith } from '@/lib/auth/request-login'

const MSG = 'Se este e-mail estiver autorizado, você receberá um link de acesso.'

test('autorizado: envia link e responde a mensagem padrão', async () => {
  const sendLink = vi.fn()
  const r = await requestLoginWith({ isAllowed: async () => true, recentRequests: async () => 0, sendLink })(' Ana@Fecomercio-RS.org.br ')
  expect(sendLink).toHaveBeenCalledWith('ana@fecomercio-rs.org.br')
  expect(r.message).toBe(MSG)
})

test('não autorizado: não envia link e responde a mesma mensagem', async () => {
  const sendLink = vi.fn()
  const r = await requestLoginWith({ isAllowed: async () => false, recentRequests: async () => 0, sendLink })('x@gmail.com')
  expect(sendLink).not.toHaveBeenCalled()
  expect(r.message).toBe(MSG)
})

test('5 pedidos na última hora: não envia e responde a mesma mensagem', async () => {
  const sendLink = vi.fn()
  const r = await requestLoginWith({ isAllowed: async () => true, recentRequests: async () => 5, sendLink })('ana@fecomercio-rs.org.br')
  expect(sendLink).not.toHaveBeenCalled()
  expect(r.message).toBe(MSG)
})

test('falha no envio não muda a resposta', async () => {
  const sendLink = vi.fn().mockRejectedValue(new Error('SMTP fora do ar'))
  const r = await requestLoginWith({ isAllowed: async () => true, recentRequests: async () => 0, sendLink })('ana@fecomercio-rs.org.br')
  expect(r.message).toBe(MSG)
})
