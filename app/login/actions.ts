"use server";

import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { allowedEmails } from "@/db/schema";
import { requestLoginWith } from "@/lib/auth/request-login";
import { countRecentLoginTokens, createLoginToken } from "@/lib/auth/tokens";
import { sendMail } from "@/lib/mail";

export async function requestLogin(email: string): Promise<{ message: string }> {
  const db = getDb();
  return requestLoginWith({
    isAllowed: async (e) => (await db.select().from(allowedEmails).where(eq(allowedEmails.email, e))).length > 0,
    recentRequests: (e) => countRecentLoginTokens(db, e, new Date()),
    sendLink: async (e) => {
      const token = await createLoginToken(db, e, new Date());
      const base = process.env.APP_URL ?? "http://localhost:3000";
      const link = `${base}/auth/confirm?token=${encodeURIComponent(token)}`;
      await sendMail([e], {
        subject: "Seu link de acesso ao Acompanha",
        text: `Abra este link para entrar no Acompanha:\n\n${link}\n\nO link vale por 15 minutos e só pode ser usado uma vez.\nSe você não pediu este acesso, ignore este e-mail.`,
        html: `<p>Abra este link para entrar no Acompanha:</p><p><a href="${link}">Entrar no Acompanha</a></p><p>O link vale por 15 minutos e só pode ser usado uma vez.<br>Se você não pediu este acesso, ignore este e-mail.</p>`,
      });
    },
  })(email);
}

export async function requestLoginAction(_prev: { message: string } | null, formData: FormData) {
  return requestLogin(String(formData.get("email") ?? ""));
}
