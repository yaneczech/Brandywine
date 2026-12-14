import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BLOCK_TYPES, blockDefinitions, getBlockDefinition } from '../../src/lib/blocks';
import { BUILT_IN_BLOCK_TYPES, checkBlocks, uploadFilePath, type BlockRow } from '../../src/lib/server/releases/checks';

let dir: string;
beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), 'k7-checks-'));
	await mkdir(join(dir, '2026'), { recursive: true });
	await writeFile(join(dir, '2026', 'there.png'), 'x');
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const block = (id: string, type: string, config: unknown): BlockRow => ({ id, type, config, page_id: 'p1', title: 'Page' });
const run = (blocks: BlockRow[], lookup: Parameters<typeof checkBlocks>[1] = getBlockDefinition) => checkBlocks(blocks, lookup, dir);

describe('built-in block types', () => {
	it('exclude compiled plugin blocks that BLOCK_TYPES contains', () => {
		const pluginTypes = blockDefinitions.map((d) => d.type).filter((t) => !BUILT_IN_BLOCK_TYPES.has(t));
		// every built-in is registered; whatever else is registered came from a compiled plugin
		for (const t of BUILT_IN_BLOCK_TYPES) expect(BLOCK_TYPES).toContain(t);
		expect(BLOCK_TYPES.length).toBe(BUILT_IN_BLOCK_TYPES.size + pluginTypes.length);
		expect(BUILT_IN_BLOCK_TYPES.has('image')).toBe(true);
	});
});

describe('uploadFilePath', () => {
	it('ignores remote links, data URIs and static files; rejects traversal', () => {
		expect(uploadFilePath('https://x.test/a.png', dir)).toBeNull();
		expect(uploadFilePath('//x.test/a.png', dir)).toBeNull();
		expect(uploadFilePath('data:image/png;base64,AA', dir)).toBeNull();
		expect(uploadFilePath('/favicon.svg', dir)).toBeNull();
		expect(uploadFilePath('/uploads/../../etc/passwd', dir)).toBeNull();
		expect(uploadFilePath('/uploads/2026/there.png', dir)).toBe(join(dir, '2026', 'there.png'));
	});
});

describe('checkBlocks', () => {
	it('blocks registered non-built-in (plugin) types and unknown types', async () => {
		const fake = (t: string) => (t === 'plug' ? { audit: undefined } : undefined);
		const issues = await run([block('1', 'plug', {}), block('2', 'nope', {})], fake);
		expect(issues.map((i) => [i.block.id, i.code])).toEqual([['1', 'plugin_block'], ['2', 'unknown_block']]);
	});

	it('reports a missing local upload with its path', async () => {
		const issues = await run([block('1', 'image', { url: '/uploads/2026/gone.png', alt: 'a' })]);
		expect(issues).toEqual([expect.objectContaining({ code: 'missing_block_file', path: '/uploads/2026/gone.png' })]);
	});

	it('accepts existing uploads, remote links and static files', async () => {
		const issues = await run([
			block('1', 'image', { url: '/uploads/2026/there.png', alt: 'a' }),
			block('2', 'image', { url: 'https://cdn.example.com/missing.png', alt: 'a' }),
			block('3', 'image', { url: '/brand/logo.svg', alt: 'a' })
		]);
		expect(issues).toEqual([]);
	});

	it('does not reject empty optional blocks or invent file slots', async () => {
		const issues = await run([block('1', 'image', {}), block('2', 'logo_download', null), block('3', 'rich_text', { html: '' })]);
		expect(issues).toEqual([]);
	});
});
