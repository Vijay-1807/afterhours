import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { openDatabase } from './database.ts';

export function workspaceDatabase() {
  const file = resolve(process.env.DATABASE_PATH || 'data/afterhours.sqlite');
  mkdirSync(dirname(file), { recursive: true });
  return openDatabase(file);
}
