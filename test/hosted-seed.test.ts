import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openDatabase } from '../server/database.ts';

function fixture(run: (options: { volume: string; database: string; outside: string }) => void) {
  const root = mkdtempSync(join(tmpdir(), 'afterhours-hosted-seed-'));
  const volume = join(root, 'volume');
  mkdirSync(volume);
  try {
    run({ volume, database: join(volume, 'afterhours.sqlite'), outside: join(root, 'ephemeral.sqlite') });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function seed(volume: string, database: string, password: string) {
  return spawnSync(process.execPath, ['server/seed.ts', '--hosted'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      RAILWAY_VOLUME_MOUNT_PATH: volume,
      DATABASE_PATH: database,
      ADMIN_EMAIL: 'hosted-admin@example.test',
      ADMIN_PASSWORD: password,
    },
  });
}

test('hosted seed requires private admin credentials and a database on the volume', () => {
  fixture(({ volume, database, outside }) => {
    assert.notEqual(seed(volume, database, '').status, 0);
    assert.notEqual(seed(volume, database, 'afterhours-admin').status, 0);
    assert.notEqual(seed(volume, outside, 'test-only-a-long-password').status, 0);
    assert.equal(existsSync(database), false);
    assert.equal(existsSync(outside), false);
  });
});

test('hosted seed is safe to rerun and creates only the configured admin and demo events', () => {
  fixture(({ volume, database }) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = seed(volume, database, 'test-only-a-long-password');
      assert.equal(result.status, 0, result.stderr);
    }
    const db = openDatabase(database);
    try {
      const accounts = db.prepare('SELECT email, role FROM users').all();
      assert.equal(accounts.length, 1);
      assert.equal(accounts[0].email, 'hosted-admin@example.test');
      assert.equal(accounts[0].role, 'admin');
      assert.equal(db.prepare('SELECT count(*) AS count FROM events').get()?.count, 4);
    } finally {
      db.close();
    }
  });
});
