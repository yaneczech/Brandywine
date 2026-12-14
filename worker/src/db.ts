import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { pgTable, text, integer, jsonb, timestamp } from 'drizzle-orm/pg-core';

// Minimal schema for write-back operations — mirrors app schema
export const assets = pgTable('assets', {
	id:             text('id').primaryKey(),
	mime:           text('mime').notNull(),
	storagePath:    text('storage_path').notNull(),
	thumbnailPath:  text('thumbnail_path'),
	convertedPaths: jsonb('converted_paths').$type<{ webp?: string; avif?: string }>(),
	metadata:       jsonb('metadata').$type<Record<string, unknown>>(),
	updatedAt:      timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Mirrors app/src/lib/db/schema/assets.ts (assetJobs) and migration 0034_media.sql
export const assetJobs = pgTable('asset_jobs', {
	id:         text('id').primaryKey(),
	assetId:    text('asset_id').notNull(),
	kind:       text('kind').notNull(),
	sourcePath: text('source_path').notNull(),
	status:     text('status').notNull(),
	generation: integer('generation').notNull(),
	attempts:   integer('attempts').notNull(),
	error:      text('error'),
	enqueuedAt: timestamp('enqueued_at', { withTimezone: true }),
	startedAt:  timestamp('started_at', { withTimezone: true }),
	finishedAt: timestamp('finished_at', { withTimezone: true }),
	createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

const sql = postgres(process.env.DATABASE_URL ?? 'postgresql://brandywine:brandywine@db:5432/brandywine');
export const db = drizzle(sql, { schema: { assets, assetJobs } });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
