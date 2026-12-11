import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from './app.ts';
import { workspaceDatabase } from './config.ts';
import { openAdminSandbox, seedDatabase } from './seed-data.ts';

const secret = process.env.JWT_SECRET?.trim();
if ((process.env.NODE_ENV === 'production' && !secret) || (secret && secret.length < 32)) {
  throw new Error('Set JWT_SECRET to at least 32 characters.');
}
const sandboxMode = process.env.ADMIN_SANDBOX === '1';
if (sandboxMode && (process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATABASE_PATH)) {
  throw new Error('The admin sandbox must use its own temporary database.');
}
if (process.env.RAILWAY_VOLUME_MOUNT_PATH) await seedDatabase(true);
const sandbox = sandboxMode ? await openAdminSandbox() : undefined;

const dist = resolve('dist');
const db = sandbox?.db ?? workspaceDatabase();
const app = createApp(db, {
  secret: secret || randomBytes(48).toString('hex'),
  resetSandbox: sandbox?.resetSandbox,
  staticDir: existsSync(resolve(dist, 'index.html')) ? dist : undefined,
});
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const server = app.listen(port, host, () => console.log('Afterhours listening at http://' + host + ':' + port));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => db.close()));
}
