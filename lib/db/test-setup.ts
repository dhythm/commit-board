import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, vi } from 'vitest';
import { closeDb } from './client';

const dir = await mkdtemp(join(tmpdir(), 'commit-board-test-'));
vi.stubEnv('PGLITE_DATA_DIR', dir);
afterAll(async () => {
  try {
    await closeDb();
  } finally {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  }
});
