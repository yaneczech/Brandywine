import { pgTable, text, integer, bigint, jsonb, timestamp, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { createId } from '../id';

export const folders = pgTable('folders', {
	id: text('id').primaryKey().$defaultFn(createId),
	// Self-referential FK — callback form required by Drizzle to avoid circular init
	parentId: text('parent_id').references((): AnyPgColumn => folders.id, { onDelete: 'set null' }),
	name: text('name').notNull(),
	path: text('path').notNull(),
	description: text('description'),
	color: text('color'),   // hex colour that tells folders apart
	icon: text('icon'),     // emoji or icon name
	sortOrder: integer('sort_order').notNull().default(0),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, (t) => [
	index('idx_folders_parent_id').on(t.parentId),
	index('idx_folders_parent_sort').on(t.parentId, t.sortOrder),
]);

export const assets = pgTable('assets', {
	id: text('id').primaryKey().$defaultFn(createId),
	filename: text('filename').notNull(),
	mime: text('mime').notNull(),
	// bigint — integer tops out at ~2 GB, video files exceed it
	size: bigint('size', { mode: 'number' }).notNull(),
	storagePath: text('storage_path').notNull(),
	thumbnailPath: text('thumbnail_path'),
	convertedPaths: jsonb('converted_paths').$type<{ webp?: string; avif?: string }>().default({}),
	folderId: text('folder_id').references(() => folders.id, { onDelete: 'set null' }),
	tags: jsonb('tags').$type<string[]>().default([]),
	metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
	hash: text('hash'),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, (t) => [
	index('idx_assets_created_at').on(t.createdAt.desc().nullsFirst()),
	index('idx_assets_mime').on(t.mime),
	index('idx_assets_folder_id').on(t.folderId),
	index('idx_assets_hash').on(t.hash).where(sql`${t.hash} IS NOT NULL`),
]);

export const assetVersions = pgTable('asset_versions', {
	id: text('id').primaryKey().$defaultFn(createId),
	assetId: text('asset_id')
		.notNull()
		.references(() => assets.id, { onDelete: 'cascade' }),
	version: integer('version').notNull(),
	storagePath: text('storage_path').notNull(),
	changelog: text('changelog'),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, (t) => [
	index('idx_asset_versions_asset_id').on(t.assetId),
]);

/** Lifecycle of one derived output; see migration 0034_media.sql */
export type AssetJobStatus = 'pending' | 'processing' | 'ready' | 'failed';

/**
 * Durable record of a derived output (preview, validation, conversion) for one
 * original. The row is written together with the asset, so a Redis or worker
 * outage cannot lose the request: the worker re-enqueues pending rows. One row
 * per asset and kind; `sourcePath` pins the original the output belongs to and
 * `generation` is bumped on every reset so a stale run cannot overwrite it.
 */
export const assetJobs = pgTable('asset_jobs', {
	id: text('id').primaryKey().$defaultFn(createId),
	assetId: text('asset_id')
		.notNull()
		.references(() => assets.id, { onDelete: 'cascade' }),
	kind: text('kind').notNull(),
	sourcePath: text('source_path').notNull(),
	status: text('status').$type<AssetJobStatus>().notNull().default('pending'),
	generation: integer('generation').notNull().default(1),
	attempts: integer('attempts').notNull().default(0),
	error: text('error'),
	enqueuedAt: timestamp('enqueued_at', { withTimezone: true }),
	startedAt: timestamp('started_at', { withTimezone: true }),
	finishedAt: timestamp('finished_at', { withTimezone: true }),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, (t) => [
	uniqueIndex('uq_asset_jobs_asset_kind').on(t.assetId, t.kind),
	index('idx_asset_jobs_open').on(t.status, t.updatedAt).where(sql`${t.status} IN ('pending', 'processing')`),
]);
