// Cloudflare Worker Reference Entrypoint for EASYFIRMS PMS
// Mirrors the Express + SQLite + R2 REST contract implemented in /server.ts for Cloudflare D1, R2, KV, Queues, and Durable Objects.

export interface Env {
  DB: any; // D1Database
  VAULT_R2: any; // R2Bucket
  SESSION_KV: any; // KVNamespace
  COMPLIANCE_QUEUE: any; // Queue
  CHAT_ROOM: any; // DurableObjectNamespace
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  SESSION_SECRET: string;
  CREDENTIAL_ENCRYPTION_KEY: string;
}

export class FirmChatRoom {
  private sessions = new Set<WebSocket>();
  constructor(_state: any, _env: Env) {}

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }
    const pair = new (globalThis as any).WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    this.sessions.add(server);
    server.addEventListener('message', (evt: MessageEvent) => {
      for (const s of this.sessions) {
        try {
          s.send(evt.data);
        } catch {
          this.sessions.delete(s);
        }
      }
    });
    server.addEventListener('close', () => this.sessions.delete(server));
    return new Response(null, { status: 101, webSocket: client } as any);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      const check = await env.DB.prepare('SELECT 1 as ok').first();
      return Response.json({ status: 'ok', runtime: 'cloudflare-workers', db: Boolean(check?.ok) });
    }

    if (url.pathname === '/ws') {
      const firmId = url.searchParams.get('firmId') || 'default';
      const id = env.CHAT_ROOM.idFromName(firmId);
      return env.CHAT_ROOM.get(id).fetch(request);
    }

    if (url.pathname.startsWith('/api/v1/files/') && request.method === 'GET' && url.pathname.endsWith('/download')) {
      const key = url.searchParams.get('key');
      if (!key) return Response.json({ error: 'Missing R2 storage key' }, { status: 400 });
      const obj = await env.VAULT_R2.get(key);
      if (!obj) return Response.json({ error: 'Not found in R2' }, { status: 404 });
      return new Response(obj.body, { headers: { 'Content-Type': obj.httpMetadata?.contentType || 'application/octet-stream' } });
    }

    // Fallback to SPA static assets
    return env.ASSETS.fetch(request);
  },

  async scheduled(_event: any, env: Env) {
    // Daily 04:00 UTC statutory deadline reminder & recurring task enqueue
    await env.COMPLIANCE_QUEUE.send({ job: 'daily-compliance-sweep', ts: new Date().toISOString() });
  },

  async queue(batch: { messages: Array<{ body: any }> }, _env: Env) {
    for (const msg of batch.messages) {
      console.log('Processed compliance job:', msg.body);
    }
  },
};
