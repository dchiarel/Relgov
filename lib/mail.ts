import nodemailer from "nodemailer";

export type Mail = { subject: string; text: string; html: string };

/**
 * Envia por SMTP (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM).
 * Sem SMTP_HOST, fora de produção, escreve o e-mail no console em vez de enviar.
 */
export async function sendMail(to: string[], mail: Mail): Promise<void> {
  if (to.length === 0) return;
  const host = process.env.SMTP_HOST;
  if (!host) {
    if (process.env.NODE_ENV === "production") throw new Error("SMTP_HOST não definido.");
    console.log(
      `\n--- E-MAIL (não enviado: SMTP_HOST ausente) ---\nPara: ${to.join(", ")}\nAssunto: ${mail.subject}\n\n${mail.text}\n---\n`,
    );
    return;
  }
  const port = Number(process.env.SMTP_PORT ?? 587);
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  await transport.sendMail({ from: process.env.MAIL_FROM, to, subject: mail.subject, text: mail.text, html: mail.html });
}
