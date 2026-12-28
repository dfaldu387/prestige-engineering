import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';

/** In production the API also serves the built web app, so one Node process is the whole system. */
export function serveWeb(app: Express): void {
  const dist = fileURLToPath(new URL('../../../web/dist', import.meta.url));
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(dist, { index: false }));
  app.get(/^\/(?!api(\/|$)|uploads(\/|$)).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(dist, 'index.html'));
  });
}
