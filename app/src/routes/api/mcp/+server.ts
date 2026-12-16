/**
 * MCP server for the brand manual (Model Context Protocol, Streamable HTTP
 * transport, JSON responses only). Lets AI assistants — Claude, ChatGPT,
 * Cursor, VS Code — read pages, colours and typography while they work.
 *
 * Access follows the manual's access mode: public manuals are open; protected
 * ones require a session that can view the manual. A personal access token of
 * an editor or admin (Admin → AI access) adds the write tools of
 * `$server/mcp-write`, which change the draft only.
 */
import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { canEdit } from '$server/permissions';
import { WRITE_TOOLS, WRITE_TOOL_LIST, type Api } from '$server/mcp-write';
import {
	ASSET_LIST_LIMIT, canReadManual, colorsMarkdown, loadBrandName, loadManualColors, loadManualSnapshot, manualMarkdown,
	pageMarkdown, pagePath, searchManual, typographyMarkdown, typographyRulesMarkdown, type ManualColors, type ManualSnapshot,
} from '$server/manual-export';

/**
 * Data sources, each loaded lazily at most once per HTTP request. Tools read
 * only what they need: get_colors never loads pages, blocks or the asset library.
 */
type Loaders = {
	snapshot: () => Promise<ManualSnapshot>;
	colors: () => Promise<ManualColors>;
	brandName: () => Promise<string>;
};

const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

type RpcRequest = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> };
type RpcResponse = { jsonrpc: '2.0'; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

type Page = ManualSnapshot['pages'][number];
type ToolResult = ReturnType<typeof text>;

/**
 * The single definition of the tools: `tools/list` publishes the metadata and
 * `tools/call` runs the handler of the same entry, so the two cannot drift.
 */
type Tool = {
	name: string;
	description: string;
	inputSchema: Record<string, unknown>;
	run: (args: Record<string, unknown>, load: Loaders) => Promise<ToolResult>;
};

const NO_ARGS = { type: 'object', properties: {}, additionalProperties: false };
const SEARCH_MAX = 20;

const TOOLS: Tool[] = [
	{
		name: 'list_pages',
		description: 'List all pages of the brand manual with their id, path, URL, parent and short description. Titles can repeat; the id identifies a page.',
		inputSchema: NO_ARGS,
		run: async (_args, load) => {
			const snap = await load.snapshot();
			const lines = snap.pages.map((p) => {
				const parent = snap.pages.find((x) => x.id === p.parentId);
				return `- ${pathOf(p, snap)} — ${p.title}${p.isLanding ? ' (home)' : ''}${parent && !parent.isLanding ? ` [in ${parent.title}]` : ''} (id: ${p.id}, ${snap.origin}${pathOf(p, snap)})${p.description ? `: ${p.description}` : ''}`;
			});
			return text(lines.join('\n') || 'The manual has no pages yet.');
		},
	},
	{
		name: 'get_page',
		description: 'Get the full content of one manual page as Markdown (texts, rules, colour codes, typefaces, asset links). Identify the page by id, path (e.g. "/logo") or title; when several pages match, the candidates are listed instead of guessing. Long file lists are paged: the note under a list gives the block and offset of the next files.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string', description: 'Page id as returned by list_pages; the most precise choice' },
				path: { type: 'string', description: 'Page path as returned by list_pages, e.g. "/logo/usage"' },
				title: { type: 'string', description: 'Page title, used when neither id nor path is given' },
				block: { type: 'string', description: 'Return only this block of the page (block id from a paging note)' },
				offset: { type: 'integer', minimum: 0, description: `Skip this many files in each file list (lists show ${ASSET_LIST_LIMIT} at a time)` },
			},
			additionalProperties: false,
		},
		run: async (args, load) => {
			const snap = await load.snapshot();
			const found = resolvePage(snap, args);
			if ('error' in found) return text(found.error, true);
			const { page } = found;

			const offset = args.offset === undefined || args.offset === null ? 0 : Number(args.offset);
			if (!Number.isInteger(offset) || offset < 0) return text('offset must be a whole number of 0 or more.', true);
			const blockId = typeof args.block === 'string' ? args.block.trim() : '';
			if (blockId && !snap.blocks.some((b) => b.id === blockId && b.pageId === page.id)) {
				return text(`Block "${blockId}" is not on page ${pathOf(page, snap)} (id: ${page.id}).`, true);
			}
			const meta = `Page id: ${page.id} · Path: ${pathOf(page, snap)}${blockId ? ` · Block: ${blockId}` : ''}${offset ? ` · Offset: ${offset}` : ''}`;
			return text(`${meta}\n\n${pageMarkdown(page, snap, 2, { assetOffset: offset, blockId: blockId || undefined, mcp: true })}`);
		},
	},
	{
		name: 'search',
		description: 'Full-text search across the brand manual. Returns the best matching pages with a short excerpt, page id and URL, and says when more pages match.',
		inputSchema: {
			type: 'object',
			properties: {
				query: { type: 'string', description: 'Words to look for' },
				limit: { type: 'number', description: `Maximum number of results (default 5, at most ${SEARCH_MAX})` },
			},
			required: ['query'],
			additionalProperties: false,
		},
		run: async (args, load) => {
			const query = String(args.query ?? '').trim();
			if (!query) return text('Provide a query.', true);
			const limit = Math.min(SEARCH_MAX, Math.max(1, Number(args.limit) || 5));
			const snap = await load.snapshot();
			const all = searchManual(snap, query, Number.POSITIVE_INFINITY);
			if (!all.length) return text(`No results for "${query}".`);
			const results = all.slice(0, limit);
			const body = results.map(({ page, markdown: md }) => {
				const idx = md.toLowerCase().indexOf(query.toLowerCase().split(/\s+/)[0]);
				const excerpt = md.slice(Math.max(0, idx - 160), idx + 240).replace(/\s+/g, ' ').trim();
				return `## ${page.title} (${pagePath(page, snap.pages)})\n…${excerpt}…\nid: ${page.id} · ${snap.origin}${pathOf(page, snap)}`;
			}).join('\n\n');
			const more = all.length > results.length
				? `\n\n_Showing ${results.length} of ${all.length} matching pages. ${limit < SEARCH_MAX ? `Call search with a higher limit (at most ${SEARCH_MAX})` : 'Refine the query'} to see the rest._`
				: '';
			return text(body + more);
		},
	},
	{
		name: 'get_colors',
		description: 'All brand colours grouped by palette, with HEX, RGB, CMYK and production references (Pantone, RAL…).',
		inputSchema: NO_ARGS,
		// Colours and palettes only: never pages, blocks or the asset library
		run: async (_args, load) => text(colorsMarkdown(await load.colors()) || 'No colours defined.'),
	},
	{
		name: 'get_typography',
		description: 'Brand typefaces with weights, roles, licences and the defined text styles (size, line height, weight, tracking), followed by the "Typography rules" section: the Typofix rule set for the manual language (variant, checking status, data version and licence, brand exceptions, and per rule a stable ID, instruction, scope, exceptions and before/after example). Follow those rules when writing text for this brand; never apply them to code or URLs.',
		inputSchema: NO_ARGS,
		run: async (_args, load) => {
			const snap = await load.snapshot();
			return text([typographyMarkdown(snap) || 'No typefaces defined.', typographyRulesMarkdown(snap)].filter(Boolean).join('\n\n'));
		},
	},
	{
		name: 'get_full_manual',
		description: 'The entire brand manual as a single Markdown document, ending with the same "Typography rules" section as get_typography. Long file lists are shortened with a note linking to the page. Prefer get_page or search for focused questions.',
		inputSchema: NO_ARGS,
		run: async (_args, load) => text(manualMarkdown(await load.snapshot())),
	},
];

const TOOL_LIST = TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema, annotations: { readOnlyHint: true } }));

function text(value: string, isError = false) {
	return { content: [{ type: 'text', text: value }], ...(isError ? { isError: true } : {}) };
}

function pathOf(page: Page, snap: ManualSnapshot): string {
	return page.isLanding ? '/' : pagePath(page, snap.pages);
}

const fold = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * The one page the arguments name, or an explanation. Never guesses: when a
 * path or title matches several pages, every candidate is listed with the id
 * that selects it.
 */
function resolvePage(snap: ManualSnapshot, args: Record<string, unknown>): { page: Page } | { error: string } {
	const id = typeof args.id === 'string' ? args.id.trim() : '';
	const rawPath = typeof args.path === 'string' ? args.path.trim() : '';
	const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
	const title = fold(rawTitle);
	const notFound = { error: 'Page not found. Call list_pages to see the available ids and paths.' };

	if (id) {
		const page = snap.pages.find((p) => p.id === id);
		return page ? { page } : notFound;
	}
	if (rawPath) {
		const path = `/${rawPath.replace(/^\/+|\/+$/g, '')}`; // "/" = home page
		const matches = snap.pages.filter((p) => pathOf(p, snap) === path);
		if (matches.length) return pickOne(snap, matches, `Path "${path}"`);
		if (!title) return notFound;
	}
	if (title) {
		const exact = snap.pages.filter((p) => fold(p.title) === title);
		const matches = exact.length ? exact : snap.pages.filter((p) => fold(p.title).includes(title));
		return matches.length ? pickOne(snap, matches, `Title "${rawTitle}"`) : notFound;
	}
	return { error: 'Give the page id, path or title. Call list_pages to see them.' };
}

function pickOne(snap: ManualSnapshot, matches: Page[], what: string): { page: Page } | { error: string } {
	if (matches.length === 1) return { page: matches[0] };
	const lines = matches.map((p) => {
		const parent = snap.pages.find((x) => x.id === p.parentId);
		return `- ${p.title} — id: ${p.id} · path: ${pathOf(p, snap)} · ${snap.origin}${pathOf(p, snap)}${parent ? ` [in ${parent.title}]` : ''}`;
	});
	return { error: `${what} matches ${matches.length} pages. Call get_page again with the id of one of them:\n${lines.join('\n')}` };
}

async function callTool(name: string, args: Record<string, unknown>, load: Loaders) {
	const tool = TOOLS.find((t) => t.name === name);
	return tool ? tool.run(args, load) : null;
}

async function handle(req: RpcRequest, origin: string, load: Loaders, api: Api | null): Promise<RpcResponse | null> {
	const id = req.id ?? null;
	const isNotification = req.id === undefined;
	const ok = (result: unknown): RpcResponse => ({ jsonrpc: '2.0', id, result });
	const fail = (code: number, message: string): RpcResponse => ({ jsonrpc: '2.0', id, error: { code, message } });

	if (req?.jsonrpc !== '2.0' || typeof req.method !== 'string') return fail(-32600, 'Invalid request');
	if (req.method.startsWith('notifications/')) return null;

	switch (req.method) {
		case 'initialize': {
			const requested = String(req.params?.protocolVersion ?? '');
			const brandName = await load.brandName();
			return ok({
				protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0],
				capabilities: { tools: { listChanged: false } },
				serverInfo: { name: 'brandywine-manual', title: `${brandName} brand manual`, version: '1.1.0' },
				instructions: api
					? `Read and write access to the draft of the ${brandName} brand manual (${origin}). Read with search, list_pages and get_page; before editing, call list_block_types and get_page_blocks. Changes are saved to the draft under the token owner's name and reach readers only after an administrator publishes them in Releases. Nothing can be deleted. Follow the manual's rules, including its typography rules, in every text you write.`
					: `Read-only access to the ${brandName} brand manual (${origin}). Use search or list_pages first, then get_page. Always follow the manual's rules when producing content for this brand.`,
			});
		}
		case 'ping':
			return ok({});
		case 'tools/list':
			return ok({ tools: api ? [...TOOL_LIST, ...WRITE_TOOL_LIST] : TOOL_LIST });
		case 'tools/call': {
			const name = String(req.params?.name ?? '');
			const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
			const writer = api ? WRITE_TOOLS.find((t) => t.name === name) : undefined;
			const result = writer ? await writer.run(args, api!) : await callTool(name, args, load);
			return result ? ok(result) : fail(-32602, `Unknown tool: ${name}`);
		}
		case 'resources/list':
			return ok({ resources: [] });
		case 'prompts/list':
			return ok({ prompts: [] });
		default:
			return isNotification ? null : fail(-32601, `Method not found: ${req.method}`);
	}
}

export const POST: RequestHandler = async ({ request, url, locals, cookies, fetch }) => {
	if (!(await canReadManual(locals.user, cookies))) {
		return json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Manual access required' } }, { status: 403 });
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 });
	}

	// Each source at most once per HTTP request, loaded lazily — and only after the access check above
	let snapPromise: Promise<ManualSnapshot> | null = null;
	let colorsPromise: Promise<ManualColors> | null = null;
	let brandPromise: Promise<string> | null = null;
	const load: Loaders = {
		snapshot: () => (snapPromise ??= loadManualSnapshot(url.origin)),
		colors: () => (colorsPromise ??= loadManualColors()),
		brandName: () => (brandPromise ??= snapPromise ? snapPromise.then((s) => s.brandName) : loadBrandName()),
	};

	// Write tools: only with a personal access token of an editor or admin. They
	// call the content API with the same token, so its route limits apply too.
	const authorization = request.headers.get('authorization');
	const api: Api | null = locals.viaToken && locals.user && canEdit(locals.user.role) && authorization
		? async (method, path, payload) => {
			const res = await fetch(path, {
				method,
				headers: { authorization, ...(payload === undefined ? {} : { 'content-type': 'application/json' }) },
				body: payload === undefined ? undefined : JSON.stringify(payload),
			});
			const data = res.status === 204 ? null : await res.json().catch(() => null);
			return { ok: res.ok, status: res.status, data };
		}
		: null;

	const batch = Array.isArray(body);
	const requests = (batch ? body : [body]) as RpcRequest[];
	const responses = (await Promise.all(requests.map((r) => handle(r, url.origin, load, api)))).filter((r): r is RpcResponse => r !== null);

	// Only notifications → 202 Accepted without a body (per Streamable HTTP)
	if (!responses.length) return new Response(null, { status: 202 });
	return json(batch ? responses : responses[0], { headers: { 'Cache-Control': 'no-store' } });
};

// No server-initiated stream: this server only answers requests.
export const GET: RequestHandler = () =>
	new Response('Method Not Allowed — use POST (MCP Streamable HTTP)', { status: 405, headers: { Allow: 'POST' } });

export const DELETE: RequestHandler = () => new Response(null, { status: 405, headers: { Allow: 'POST' } });
