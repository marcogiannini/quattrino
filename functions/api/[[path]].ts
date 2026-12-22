import { d1Table, handleApi, type D1Like } from '../../server/api';

interface Env {
  DB?: D1Like;
  ACCESS_KEY?: string;
}

/** Tutte le richieste a /api/* passano da qui (Cloudflare Pages Functions). */
export const onRequest = async (ctx: { request: Request; env: Env }): Promise<Response> => {
  if (!ctx.env.DB) return new Response(JSON.stringify({ error: 'database-not-configured' }), { status: 503 });
  return handleApi(ctx.request, { files: d1Table(ctx.env.DB), accessKey: ctx.env.ACCESS_KEY });
};
