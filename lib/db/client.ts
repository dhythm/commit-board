import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import { seedDatabase, insertSeedUsers } from './records';
import { createTables, meta, users } from './schema';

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
      await tx.execute(
        sql`ALTER TABLE declarations ADD COLUMN IF NOT EXISTS deadline text`,
      );
      await tx.execute(sql`ALTER TABLE declarations
        ADD COLUMN IF NOT EXISTS team_id text REFERENCES teams,
        ADD COLUMN IF NOT EXISTS predecessor_id text,
        ADD COLUMN IF NOT EXISTS relay_id text,
        ADD COLUMN IF NOT EXISTS relay_order integer,
        ADD COLUMN IF NOT EXISTS relay_from_id text,
        ADD COLUMN IF NOT EXISTS draft boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS pledge_goal integer,
        ADD COLUMN IF NOT EXISTS requires_approval boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS approved_at text`);
      await tx.execute(
        sql`ALTER TABLE pledges ADD COLUMN IF NOT EXISTS comment text`,
      );
      await tx.execute(
        sql`ALTER TABLE activity ADD COLUMN IF NOT EXISTS body text, ADD COLUMN IF NOT EXISTS approved boolean`,
      );
      await tx.execute(
        sql`ALTER TABLE declarations ADD COLUMN IF NOT EXISTS had_witness_at_creation boolean`,
      );
      await tx.execute(
        sql`UPDATE declarations SET had_witness_at_creation = (witness IS NOT NULL) WHERE had_witness_at_creation IS NULL`,
      );
      await tx.execute(
        sql`ALTER TABLE declarations ALTER COLUMN had_witness_at_creation SET NOT NULL`,
      );
      await tx.execute(
        sql`ALTER TABLE declarations ADD COLUMN IF NOT EXISTS user_id text REFERENCES "user"`,
      );
      if (!(await tx.select().from(meta).limit(1)).length)
        await seedDatabase(tx);
      else if (
        !(await tx.select({ id: users.id }).from(users).limit(1)).length
      ) {
        await insertSeedUsers(tx);
        await tx.execute(
          sql`UPDATE declarations d SET user_id = u.id FROM "user" u WHERE d.user_id IS NULL AND d.id = replace(u.id, 'seed-user-', 'seed-') AND d.author = u.name`,
        );
      }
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
