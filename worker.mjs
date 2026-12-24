// Versi Cloudflare: Worker meneruskan /api ke satu Durable Object yang memegang database SQLite toko.
// File tampilan (folder public) dilayani langsung oleh Cloudflare Static Assets.
import { DurableObject } from 'cloudflare:workers';
import apiModule from './api.js';
import actions from './actions.js';

const { createApi, HEADERS } = apiModule;
const { AppError } = actions;

/** Meniru antarmuka node:sqlite di atas SQLite milik Durable Object. */
function adapter(storage) {
  const sql = storage.sql;
  return {
    exec: q => { sql.exec(q); },
    prepare: q => ({
      get: (...a) => sql.exec(q, ...a).toArray()[0],
      all: (...a) => sql.exec(q, ...a).toArray(),
      run: (...a) => { const c = sql.exec(q, ...a); c.toArray(); return { changes: c.rowsWritten }; },
    }),
    transaction: fn => storage.transactionSync(fn),
  };
}

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.api = createApi(adapter(ctx.storage), { setupCode: env.SETUP_CODE });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const out = await this.api.handle({
      method: request.method, url, secure: url.protocol === 'https:',
      headers: { ...Object.fromEntries(request.headers), host: url.host },
      ip: request.headers.get('cf-connecting-ip') || '-',
      json: async limit => {
        const text = await request.text();
        if (text.length > limit) throw new AppError('Data terlalu besar', 413);
        try { const v = JSON.parse(text || '{}'); if (v && typeof v === 'object') return v; } catch { /* di bawah */ }
        throw new AppError('Permintaan tidak valid');
      },
    });
    const headers = new Headers({ ...HEADERS, 'Content-Type': out.type, 'Cache-Control': 'no-store', ...out.headers });
    out.cookies.forEach(c => headers.append('Set-Cookie', c));
    const body = out.type === 'application/json' ? JSON.stringify(out.body) : out.body;
    return new Response(body, { status: out.status, headers });
  }
}

export default {
  fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return new Response('Tidak ditemukan', { status: 404 });
    return env.STORE.get(env.STORE.idFromName('toko')).fetch(request);
  },
};
