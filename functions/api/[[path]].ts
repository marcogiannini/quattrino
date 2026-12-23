import { d1History, d1Receipts, d1Table, handleApi, type D1Like } from '../../server/api';
import { d1AuthStore, hasSession } from '../../server/auth';

interface Env {
  DB?: D1Like;
  ACCESS_KEY?: string;
  LOGIN_EMAIL?: string;
  LOGIN_HASH?: string;
  SESSION_SECRET?: string;
}

/** Tutte le richieste a /api/* passano da qui (Cloudflare Pages Functions). */
export const onRequest = async (ctx: { request: Request; env: Env }): Promise<Response> => {
  if (!ctx.env.DB) return new Response(JSON.stringify({ error: 'database-not-configured' }), { status: 503 });
  const session = await hasSession(ctx.request, {
    email: ctx.env.LOGIN_EMAIL,
    passwordHash: ctx.env.LOGIN_HASH,
    sessionSecret: ctx.env.SESSION_SECRET,
    store: d1AuthStore(ctx.env.DB),
  });
  return handleApi(ctx.request, { files: d1Table(ctx.env.DB), history: d1History(ctx.env.DB), receipts: d1Receipts(ctx.env.DB), accessKey: ctx.env.ACCESS_KEY, session });
};
