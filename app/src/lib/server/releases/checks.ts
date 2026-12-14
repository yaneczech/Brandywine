/**
 * Pure helpers for the checks before publishing (K7). No database access, so
 * they are unit-testable. `validateDraft` in ./index.ts feeds them rows.
 */
import { access } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import type { BlockAuditContext, BlockDefinition } from '$lib/blocks/types';

/**
 * Block types that ship as folders in src/lib/blocks. Read from the same
 * filesystem glob the registry uses, so compiled-plugin blocks (which
 * BLOCK_TYPES also contains) and runtime-plugin blocks are not in it.
 * Registers nothing.
 */
const builtInModules = import.meta.glob<{ default?: { type?: string } }>('../../blocks/*/index.ts', { eager: true });
export const BUILT_IN_BLOCK_TYPES: ReadonlySet<string> = new Set(
	Object.values(builtInModules).map((m) => m.default?.type).filter((t): t is string => typeof t === 'string')
);

/** Local file behind a stored path, or null for remote URLs, data URIs and static files shipped with the app. */
export function uploadFilePath(path: string, uploadDir: string): string | null {
	if (/^(https?:)?\/\//i.test(path) || path.startsWith('data:')) return null;
	let relative: string;
	if (path.startsWith('/uploads/')) relative = path.slice('/uploads/'.length);
	else if (path.startsWith('/')) return null;
	else relative = path;
	try {
		relative = decodeURIComponent(relative);
	} catch {
		/* keep the raw text; a malformed escape cannot match a file */
	}
	const root = resolve(uploadDir);
	const full = resolve(join(root, relative));
	return full.startsWith(root + sep) ? full : null;
}

export type BlockRow = { id: string; type: string; config: unknown; page_id: string; title: string };

export type BlockCheckIssue =
	| { code: 'unknown_block' | 'plugin_block'; block: BlockRow }
	| { code: 'missing_block_file'; block: BlockRow; path: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Runs a built-in block's own `audit()` hook, the same one the manual audit
 * uses, but keeps only its `broken()` reports (a referenced upload that does
 * not exist). `empty`, missing alt text and other warnings are ignored on
 * purpose: an empty optional block must not stop a release. The path comes
 * from the failing `fileExists` call, so nothing is guessed.
 */
export async function missingFilesOfBlock(
	def: Pick<BlockDefinition, 'audit'>,
	config: Record<string, unknown>,
	exists: (path: string) => boolean
): Promise<string[]> {
	if (!def.audit) return [];
	const missing: string[] = [];
	let lastMiss: string | null = null;
	const fileExists = (url: string) => {
		const ok = exists(url);
		if (!ok) lastMiss = url;
		return ok;
	};
	const none = () => {};
	const ctx: BlockAuditContext = {
		empty: none, missingAlt: none, warn: none,
		broken: () => {
			if (lastMiss && !missing.includes(lastMiss)) missing.push(lastMiss);
		},
		fileExists,
		str: (v) => (typeof v === 'string' ? v.trim() : ''),
		arr: <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []),
		richHasContent: () => true,
		colorRows: [], palettes: [], fontRows: [],
		assetsFor: () => []
	};
	try {
		def.audit(config, ctx);
	} catch {
		/* a hook that needs library data it cannot get here must not block publishing */
	}
	return missing;
}

/** Synchronous existence probe over a pre-resolved set of files, so audit hooks (which are sync) can use it. */
export async function resolveExistence(urls: Iterable<string>, uploadDir: string): Promise<(url: string) => boolean> {
	const present = new Map<string, boolean>();
	await Promise.all([...new Set(urls)].map(async (url) => {
		const file = uploadFilePath(url, uploadDir);
		present.set(url, file === null ? true : await access(file).then(() => true, () => false));
	}));
	return (url) => present.get(url) ?? true;
}

/** Every string inside a config, so referenced paths can be probed before the sync audit runs. */
export function collectStrings(value: unknown, out: string[] = [], depth = 0): string[] {
	if (depth > 8) return out;
	if (typeof value === 'string') {
		if (value.length < 500 && !value.includes('\n')) out.push(value.trim());
	}
	else if (Array.isArray(value)) for (const v of value) collectStrings(v, out, depth + 1);
	else if (isObject(value)) for (const v of Object.values(value)) collectStrings(v, out, depth + 1);
	return out;
}

/**
 * Classifies enabled blocks of enabled pages.
 * - type known to nobody: unknown_block (error)
 * - type outside the built-in list (compiled or runtime plugin): plugin_block (error). A release copies
 *   block data only; there is no frozen copy of plugin output, so the page could change after publishing.
 * - built-in type: missing_block_file for each referenced local upload that does not exist.
 */
export async function checkBlocks(
	blocks: BlockRow[],
	lookup: (type: string) => Pick<BlockDefinition, 'audit'> | undefined,
	uploadDir: string
): Promise<BlockCheckIssue[]> {
	const issues: BlockCheckIssue[] = [];
	const builtIn = blocks.filter((b) => BUILT_IN_BLOCK_TYPES.has(b.type));
	const exists = await resolveExistence(builtIn.flatMap((b) => collectStrings(b.config)), uploadDir);
	for (const block of blocks) {
		if (!BUILT_IN_BLOCK_TYPES.has(block.type)) {
			issues.push({ code: lookup(block.type) ? 'plugin_block' : 'unknown_block', block });
			continue;
		}
		const def = lookup(block.type);
		if (!def) continue;
		const config = isObject(block.config) ? block.config : {};
		for (const path of await missingFilesOfBlock(def, config, exists)) issues.push({ code: 'missing_block_file', block, path });
	}
	return issues;
}
