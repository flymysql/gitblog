import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { createModerationGateway } from './gateway.mjs';

export async function serveModeration({ host = '127.0.0.1', port = 48128, ...options }) {
  const handler = createModerationGateway(options);
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://moderation.invalid');
      if (path.pathname !== '/api/moderation') { res.writeHead(404).end(); return; }
      const body = ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : Readable.toWeb(req);
      const response = await handler(new Request(path.href, {
        method: req.method, headers: req.headers, ...(body ? { body, duplex: 'half' } : {}),
      }));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (!response.body) res.end();
      else Readable.fromWeb(response.body).pipe(res);
    } catch {
      res.writeHead(400, { 'Cache-Control': 'no-store' }).end();
    }
  });
  server.requestTimeout = 15_000;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  return server;
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const env = process.env;
  await serveModeration({
    host: env.HOST || '127.0.0.1', port: Number(env.PORT || 48128),
    origin: env.GITBLOG_ADMIN_ORIGIN, grantKey: env.WALINE_MODERATION_GRANT_KEY,
    walineOrigin: env.WALINE_ORIGIN, email: env.WALINE_MODERATOR_EMAIL, password: env.WALINE_MODERATOR_PASSWORD,
  });
  console.log('GitBlog moderation listening');
}
