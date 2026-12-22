import { d1Attempts, guard } from '../server/auth';

interface Env {
  DB?: Parameters<typeof d1Attempts>[0];
  LOGIN_EMAIL?: string;
  LOGIN_HASH?: string;
  SESSION_SECRET?: string;
}

/** Passa da qui ogni richiesta (pagina, file statici e /api/*): prima l'accesso, poi il resto. */
export const onRequest = async (ctx: { request: Request; env: Env; next: () => Promise<Response> }): Promise<Response> => {
  const blocked = await guard(ctx.request, {
    email: ctx.env.LOGIN_EMAIL,
    passwordHash: ctx.env.LOGIN_HASH,
    sessionSecret: ctx.env.SESSION_SECRET,
    attempts: ctx.env.DB ? d1Attempts(ctx.env.DB) : undefined,
  });
  return blocked ?? ctx.next();
};
