import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  unique,
} from 'drizzle-orm/pg-core';
import type {
  ActivityEvent,
  Cadence,
  GoalType,
  PauseStatus,
  Provider,
  Tag,
  Visibility,
} from '../types';

const timestamps = () => ({
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});
export const users = pgTable('user', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text(),
  ...timestamps(),
});
const userRef = () =>
  text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });
export const sessions = pgTable('session', {
  id: text().primaryKey(),
  userId: userRef(),
  token: text().notNull().unique(),
  expiresAt: text('expires_at').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  ...timestamps(),
});
export const accounts = pgTable(
  'account',
  {
    id: text().primaryKey(),
    userId: userRef(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').$type<Provider>().notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    password: text(),
    ...timestamps(),
  },
  (table) => [unique().on(table.providerId, table.accountId)],
);

export const teams = pgTable('teams', {
  id: text().primaryKey(),
  name: text().notNull(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.id),
  createdAt: text('created_at').notNull(),
});
export const teamMembers = pgTable(
  'team_members',
  {
    teamId: text('team_id')
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    userId: userRef(),
  },
  (table) => [primaryKey({ columns: [table.teamId, table.userId] })],
);

export const declarations = pgTable('declarations', {
  teamId: text('team_id').references(() => teams.id),
  predecessorId: text('predecessor_id'),
  relayId: text('relay_id'),
  relayOrder: integer('relay_order'),
  relayFromId: text('relay_from_id'),
  userId: text('user_id').references(() => users.id),
  id: text().primaryKey(),
  position: serial().notNull(),
  visibility: text().$type<Visibility>().notNull().default('public'),
  draft: boolean().notNull().default(false),
  author: text().notNull(),
  text: text().notNull(),
  cadence: text().$type<Cadence>().notNull(),
  target: integer().notNull(),
  createdAt: text('created_at').notNull(),
  deadline: text(),
  pledgeGoal: integer('pledge_goal'),
  requiresApproval: boolean('requires_approval').notNull().default(false),
  approvedAt: text('approved_at'),
  cheers: integer().notNull(),
  tags: jsonb().$type<Tag[]>().notNull(),
  witness: text(),
  hadWitnessAtCreation: boolean('had_witness_at_creation').notNull(),
  witnessCheers: integer('witness_cheers').notNull(),
  goalType: text('goal_type').$type<GoalType>().notNull(),
  goalValue: integer('goal_value').notNull(),
});

const declarationId = () =>
  text('declaration_id')
    .notNull()
    .references(() => declarations.id, { onDelete: 'cascade' });

export const watches = pgTable(
  'watches',
  {
    userId: userRef(),
    declarationId: declarationId(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.declarationId] })],
);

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
  comment: text(),
  amount: integer().notNull(),
  at: text().notNull(),
});

export const reservedMessages = pgTable('reserved_messages', {
  id: serial().primaryKey(),
  declarationId: declarationId(),
  supporter: text().notNull(),
  body: text().notNull(),
  at: text().notNull(),
});

export const reports = pgTable('reports', {
  id: serial().primaryKey(),
  declarationId: declarationId(),
  body: text().notNull(),
  at: text().notNull(),
});

export const pauses = pgTable('pauses', {
  id: serial().primaryKey(),
  declarationId: declarationId(),
  from: text('from_date').notNull(),
  to: text('to_date').notNull(),
  reason: text().notNull(),
  status: text().$type<PauseStatus>().notNull(),
  requestedAt: text('requested_at').notNull(),
  decidedAt: text('decided_at'),
  decidedBy: text('decided_by'),
});

export const reportComments = pgTable('report_comments', {
  id: serial().primaryKey(),
  reportId: integer('report_id')
    .notNull()
    .references(() => reports.id, { onDelete: 'cascade' }),
  author: text().notNull(),
  body: text().notNull(),
  at: text().notNull(),
});

export const questions = pgTable('questions', {
  id: serial().primaryKey(),
  declarationId: declarationId(),
  askerUserId: text('asker_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  asker: text().notNull(),
  body: text().notNull(),
  answer: text(),
  answeredAt: text('answered_at'),
  at: text().notNull(),
});

export const activity = pgTable('activity', {
  approved: boolean(),
  seq: serial().primaryKey(),
  at: text().notNull(),
  type: text().$type<ActivityEvent['type']>().notNull(),
  declarationId: declarationId(),
  author: text().notNull(),
  text: text().notNull(),
  completed: boolean(),
  body: text(),
  witness: text(),
  supporter: text(),
  amount: integer(),
});

export const meta = pgTable('meta', {
  key: text().primaryKey(),
  value: text().notNull(),
});

export const createTables = `
  CREATE TABLE IF NOT EXISTS "user" (
    id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, email_verified boolean NOT NULL DEFAULT false,
    image text, created_at text NOT NULL, updated_at text NOT NULL
  );
  CREATE TABLE IF NOT EXISTS session (
    id text PRIMARY KEY, user_id text NOT NULL REFERENCES "user" ON DELETE CASCADE, token text NOT NULL UNIQUE,
    expires_at text NOT NULL, created_at text NOT NULL, updated_at text NOT NULL, ip_address text, user_agent text
  );
  CREATE TABLE IF NOT EXISTS account (
    id text PRIMARY KEY, user_id text NOT NULL REFERENCES "user" ON DELETE CASCADE, account_id text NOT NULL,
    provider_id text NOT NULL CHECK (provider_id IN ('line', 'google')), access_token text, refresh_token text, password text,
    created_at text NOT NULL, updated_at text NOT NULL, UNIQUE(provider_id, account_id)
  );
  CREATE TABLE IF NOT EXISTS teams (
    id text PRIMARY KEY, name text NOT NULL, owner_id text NOT NULL REFERENCES "user", created_at text NOT NULL
  );
  CREATE TABLE IF NOT EXISTS team_members (
    team_id text NOT NULL REFERENCES teams ON DELETE CASCADE, user_id text NOT NULL REFERENCES "user" ON DELETE CASCADE,
    PRIMARY KEY (team_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS declarations (
    team_id text REFERENCES teams,
    predecessor_id text,
    relay_id text, relay_order integer, relay_from_id text,
    user_id text REFERENCES "user",
    id text PRIMARY KEY, position serial NOT NULL, author text NOT NULL, text text NOT NULL,
    visibility text NOT NULL DEFAULT 'public',
    draft boolean NOT NULL DEFAULT false,
    cadence text NOT NULL, target integer NOT NULL, created_at text NOT NULL, deadline text, pledge_goal integer, cheers integer NOT NULL,
    requires_approval boolean NOT NULL DEFAULT false, approved_at text,
    tags jsonb NOT NULL, witness text, had_witness_at_creation boolean NOT NULL, witness_cheers integer NOT NULL, goal_type text NOT NULL, goal_value integer NOT NULL
  );
  CREATE TABLE IF NOT EXISTS watches (
    user_id text NOT NULL REFERENCES "user" ON DELETE CASCADE,
    declaration_id text NOT NULL REFERENCES declarations ON DELETE CASCADE,
    created_at text NOT NULL, PRIMARY KEY (user_id, declaration_id)
  );
  CREATE TABLE IF NOT EXISTS checkins (
    id serial PRIMARY KEY, declaration_id text NOT NULL REFERENCES declarations ON DELETE CASCADE, period_key text NOT NULL
  );
  CREATE INDEX IF NOT EXISTS checkins_declaration_idx ON checkins (declaration_id);
  CREATE TABLE IF NOT EXISTS pledges (
    id serial PRIMARY KEY, declaration_id text NOT NULL REFERENCES declarations ON DELETE CASCADE,
    supporter text NOT NULL, amount integer NOT NULL, at text NOT NULL, comment text
  );
  CREATE TABLE IF NOT EXISTS reserved_messages (
    id serial PRIMARY KEY, declaration_id text NOT NULL REFERENCES declarations ON DELETE CASCADE,
    supporter text NOT NULL, body text NOT NULL, at text NOT NULL
  );
  CREATE TABLE IF NOT EXISTS pauses (
    id serial PRIMARY KEY, declaration_id text NOT NULL REFERENCES declarations ON DELETE CASCADE,
    from_date text NOT NULL, to_date text NOT NULL, reason text NOT NULL,
    status text NOT NULL CHECK (status IN ('pending','approved','rejected','cancelled')),
    requested_at text NOT NULL, decided_at text, decided_by text
  );
  CREATE TABLE IF NOT EXISTS reports (
    id serial PRIMARY KEY, declaration_id text NOT NULL REFERENCES declarations ON DELETE CASCADE,
    body text NOT NULL, at text NOT NULL
  );
  CREATE TABLE IF NOT EXISTS report_comments (
    id serial PRIMARY KEY, report_id integer NOT NULL REFERENCES reports ON DELETE CASCADE,
    author text NOT NULL, body text NOT NULL, at text NOT NULL
  );
  CREATE TABLE IF NOT EXISTS questions (
    id serial PRIMARY KEY, declaration_id text NOT NULL REFERENCES declarations ON DELETE CASCADE,
    asker_user_id text NOT NULL REFERENCES "user" ON DELETE CASCADE, asker text NOT NULL, body text NOT NULL,
    answer text, answered_at text, at text NOT NULL
  );
  CREATE TABLE IF NOT EXISTS activity (
    seq serial PRIMARY KEY, at text NOT NULL, type text NOT NULL, declaration_id text NOT NULL REFERENCES declarations ON DELETE CASCADE,
    author text NOT NULL, text text NOT NULL, completed boolean, approved boolean, witness text, supporter text, amount integer, body text
  );
  CREATE TABLE IF NOT EXISTS meta (key text PRIMARY KEY, value text NOT NULL);
`;
