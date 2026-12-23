import { d1Attempts, d1AuthStore, guard, resendMailer } from '../server/auth';

interface Env {
  DB?: Parameters<typeof d1Attempts>[0];
  LOGIN_EMAIL?: string;
  LOGIN_HASH?: string;
  SESSION_SECRET?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
}

/** Passa da qui ogni richiesta (pagina, file statici e /api/*): prima l'accesso, poi il resto. */
export const onRequest = async (ctx: { request: Request; env: Env; next: () => Promise<Response> }): Promise<Response> => {
  const { env } = ctx;
  const blocked = await guard(ctx.request, {
    email: env.LOGIN_EMAIL,
    passwordHash: env.LOGIN_HASH,
    sessionSecret: env.SESSION_SECRET,
    attempts: env.DB ? d1Attempts(env.DB) : undefined,
    store: env.DB ? d1AuthStore(env.DB) : undefined,
    sendMail: env.RESEND_API_KEY && env.LOGIN_EMAIL ? resendMailer(env.RESEND_API_KEY, env.LOGIN_EMAIL.trim(), env.MAIL_FROM || undefined) : undefined,
  });
  return blocked ?? ctx.next();
};
