import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { seedDatabase } from './records';
import { createTables, declarations } from './schema';

async function connect() {
  const client = new PGlite(
    process.env.PGLITE_DATA_DIR ?? join(process.cwd(), '.pglite'),
  );
  try {
    await client.exec(createTables);
    await client.exec(
      "ALTER TABLE declarations ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public'",
    );
    const db = drizzle(client);
    await db.transaction(async (tx) => {
      if (
        !(await tx.select({ id: declarations.id }).from(declarations).limit(1))
          .length
      )
        await seedDatabase(tx);
    });
    return db;
  } catch (error) {
    await client.close();
    throw error;
  }
}

const shared = globalThis as typeof globalThis & {
  __commitBoardDb?: ReturnType<typeof connect>;
};

export function getDb() {
  return (shared.__commitBoardDb ??= connect().catch((error: unknown) => {
    delete shared.__commitBoardDb;
    throw error;
  }));
}

export async function closeDb() {
  if (!shared.__commitBoardDb) return;
  await (await shared.__commitBoardDb).$client.close();
  delete shared.__commitBoardDb;
}
