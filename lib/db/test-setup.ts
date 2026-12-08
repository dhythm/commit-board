import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, vi } from 'vitest';
import { closeDb, getDb } from './client';

const dir = await mkdtemp(join(tmpdir(), 'commit-board-test-'));
vi.stubEnv('PGLITE_DATA_DIR', dir);
beforeAll(async () => {
  await getDb();
}, 30000);
afterAll(async () => {
  try {
    await closeDb();
  } finally {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  }
});
