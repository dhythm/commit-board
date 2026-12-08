import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
} from 'drizzle-orm/pg-core';
import type {
  ActivityEvent,
  Cadence,
  GoalType,
  Tag,
  Visibility,
} from '../types';

export const declarations = pgTable('declarations', {
  id: text().primaryKey(),
  position: serial().notNull(),
  visibility: text().$type<Visibility>().notNull().default('public'),
  author: text().notNull(),
  text: text().notNull(),
  cadence: text().$type<Cadence>().notNull(),
  target: integer().notNull(),
  createdAt: text('created_at').notNull(),
  cheers: integer().notNull(),
  tags: jsonb().$type<Tag[]>().notNull(),
  witness: text(),
  witnessCheers: integer('witness_cheers').notNull(),
  goalType: text('goal_type').$type<GoalType>().notNull(),
  goalValue: integer('goal_value').notNull(),
});

const declarationId = () =>
  text('declaration_id')
    .notNull()
    .references(() => declarations.id, { onDelete: 'cascade' });

export const checkins = pgTable(
  'checkins',
  {
    id: serial().primaryKey(),
    declarationId: declarationId(),
    periodKey: text('period_key').notNull(),
  },
  (table) => [index('checkins_declaration_idx').on(table.declarationId)],
);

export const pledges = pgTable('pledges', {
  id: serial().primaryKey(),
  declarationId: declarationId(),
  supporter: text().notNull(),
  amount: integer().notNull(),
  at: text().notNull(),
});

export const activity = pgTable('activity', {
  seq: serial().primaryKey(),
  at: text().notNull(),
  type: text().$type<ActivityEvent['type']>().notNull(),
  declarationId: declarationId(),
  author: text().notNull(),
  text: text().notNull(),
  completed: boolean(),
  witness: text(),
  supporter: text(),
  amount: integer(),
});

export const meta = pgTable('meta', {
  key: text().primaryKey(),
  value: text().notNull(),
});

export const createTables = `
  CREATE TABLE IF NOT EXISTS declarations (
    id text PRIMARY KEY, position serial NOT NULL, author text NOT NULL, text text NOT NULL,
    visibility text NOT NULL DEFAULT 'public',
    cadence text NOT NULL, target integer NOT NULL, created_at text NOT NULL, cheers integer NOT NULL,
    tags jsonb NOT NULL, witness text, witness_cheers integer NOT NULL, goal_type text NOT NULL, goal_value integer NOT NULL
  );
  CREATE TABLE IF NOT EXISTS checkins (
    id serial PRIMARY KEY, declaration_id text NOT NULL REFERENCES declarations ON DELETE CASCADE, period_key text NOT NULL
  );
  CREATE INDEX IF NOT EXISTS checkins_declaration_idx ON checkins (declaration_id);
  CREATE TABLE IF NOT EXISTS pledges (
    id serial PRIMARY KEY, declaration_id text NOT NULL REFERENCES declarations ON DELETE CASCADE,
    supporter text NOT NULL, amount integer NOT NULL, at text NOT NULL
  );
  CREATE TABLE IF NOT EXISTS activity (
    seq serial PRIMARY KEY, at text NOT NULL, type text NOT NULL, declaration_id text NOT NULL REFERENCES declarations ON DELETE CASCADE,
    author text NOT NULL, text text NOT NULL, completed boolean, witness text, supporter text, amount integer
  );
  CREATE TABLE IF NOT EXISTS meta (key text PRIMARY KEY, value text NOT NULL);
`;
