/**
 * Write tools of the MCP server, offered only to a request authenticated by a
 * personal access token of an editor or admin. Every tool calls the same
 * content API the admin uses (through `api`), so validation, events, block
 * versions and the draft/release split apply unchanged. Changes land in the
 * draft; nothing here deletes, publishes or touches settings.
 */

export type ApiResult = { ok: boolean; status: number; data: unknown };
export type Api = (method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown) => Promise<ApiResult>;
type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

export type WriteTool = {
	name: string;
	description: string;
	inputSchema: Record<string, unknown>;
	readOnly?: boolean;
	run: (args: Record<string, unknown>, api: Api) => Promise<ToolResult>;
};

const out = (value: unknown): ToolResult => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });
const fail = (message: string): ToolResult => ({ content: [{ type: 'text', text: message }], isError: true });

function apiError(r: ApiResult, what: string): ToolResult {
	const data = r.data as { message?: string; code?: string; current?: { version?: number } } | null;
	if (r.status === 409 && data?.current?.version !== undefined) {
		return fail(`${what}: someone changed this block meanwhile (now version ${data.current.version}). Call get_page_blocks, merge your change into the current config and try again with that version.`);
	}
	return fail(`${what} failed (${r.status}): ${data?.message ?? data?.code ?? 'error'}`);
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);

export function slugify(title: string): string {
	return title.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
		.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'page';
}

/**
 * Blocks an AI may add, with the shape of their config. Every block also takes
 * `heading` (string). Other block types stay editable in the admin.
 */
export const WRITABLE_BLOCKS: Record<string, { use: string; config: Record<string, unknown> }> = {
	rich_text: { use: 'Running text with formatting', config: { content: [{ type: 'text', html: '<p>Paragraph with <strong>bold</strong> text.</p>' }] } },
	callout: { use: 'A highlighted note; tone is info, success, warning or danger', config: { tone: 'info', title: 'Note', text: 'Short message.' } },
	quote: { use: 'A quotation', config: { quote: 'Text of the quote', author: 'Name', role: 'Role' } },
	do_dont: { use: 'Correct and incorrect usage side by side', config: { items: [{ type: 'do', text: 'Say what the reader gets first.' }, { type: 'dont', text: 'Hide the point at the end.' }] } },
	table: { use: 'A simple table', config: { headers: ['Column A', 'Column B'], rows: [['a1', 'b1'], ['a2', 'b2']] } },
	accordion: { use: 'Questions and answers', config: { items: [{ question: 'Question?', answer: 'Answer.' }] } },
	stats: { use: 'Key numbers', config: { items: [{ value: '3', label: 'Brand colours', description: 'optional' }] } },
	process: { use: 'Numbered steps', config: { steps: [{ title: 'Step', description: 'What happens.' }] } },
	links: { use: 'A list of links', config: { items: [{ title: 'Title', url: 'https://example.com', description: 'optional' }] } },
	code: { use: 'A code sample', config: { language: 'css', code: ':root { --brand: #1f6f50; }' } },
	divider: { use: 'A visual break', config: {} },
	colors: { use: 'Shows brand colours; source is "all" or a palette name; display is cards', config: { source: 'all', display: 'cards', showCodes: true, showContrast: true } },
	contrast_checker: { use: 'Contrast of two colours', config: { foreground: '#1a1a1a', background: '#f7f5f0' } },
	text_styles: { use: 'Shows the text styles from Typography', config: { description: 'optional intro' } },
	typofix_rules: { use: 'Typography rules from Typofix plus the brand\'s own', config: { brandRules: [{ category: 'Brand name', rule: 'Always one word', correct: 'Fernhill', wrong: 'Fern Hill' }] } },
};

function blockConfig(type: string, args: Record<string, unknown>): Record<string, unknown> | ToolResult {
	if (!WRITABLE_BLOCKS[type]) return fail(`Block type "${type}" cannot be written by AI. Call list_block_types for the ones that can.`);
	const config = obj(args.config) ?? {};
	const heading = str(args.heading);
	return heading ? { ...config, heading } : config;
}

type PageRow = { id: string; title: string; slug: string; parentId: string | null; isLanding?: boolean; description?: string | null };

async function findPage(api: Api, ref: string): Promise<PageRow | ToolResult> {
	const r = await api('GET', '/api/manual/pages');
	if (!r.ok) return apiError(r, 'Listing pages');
	const pages = (Array.isArray(r.data) ? r.data : (obj(r.data)?.pages as PageRow[] | undefined) ?? []) as PageRow[];
	const wanted = ref.trim().toLowerCase();
	const hits = pages.filter((p) => p.id === ref || p.slug === wanted.replace(/^\//, '') || p.title.toLowerCase() === wanted || (wanted === '/' && p.isLanding));
	if (hits.length === 1) return hits[0];
	if (!hits.length) return fail(`No page matches "${ref}". Call list_pages for ids.`);
	return fail(`"${ref}" matches several pages: ${hits.map((p) => `${p.title} (${p.id})`).join(', ')}. Use the id.`);
}

const isResult = (v: unknown): v is ToolResult => !!v && typeof v === 'object' && 'content' in (v as object);

export const WRITE_TOOLS: WriteTool[] = [
	{
		name: 'list_block_types',
		description: 'Block types AI may add or edit, with what each is for and an example config. Every block also accepts a "heading".',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		readOnly: true,
		run: async () => out(WRITABLE_BLOCKS),
	},
	{
		name: 'get_page_blocks',
		description: 'The draft blocks of one page with id, type, version and config, for editing. Identify the page by id, path such as /logo, or title.',
		inputSchema: { type: 'object', properties: { page: { type: 'string' } }, required: ['page'], additionalProperties: false },
		readOnly: true,
		run: async (args, api) => {
			const page = await findPage(api, str(args.page));
			if (isResult(page)) return page;
			const r = await api('GET', `/api/manual/pages/${encodeURIComponent(page.id)}/blocks`);
			if (!r.ok) return apiError(r, 'Reading blocks');
			const blocks = (r.data as { id: string; type: string; version: number; enabled: boolean; config: unknown }[])
				.map(({ id, type, version, enabled, config }) => ({ id, type, version, enabled, config }));
			return out({ page: { id: page.id, title: page.title, slug: page.slug, parentId: page.parentId }, blocks });
		},
	},
	{
		name: 'create_page',
		description: 'Create a page in the manual draft. Without parentId it is a chapter; slug is derived from the title when omitted.',
		inputSchema: {
			type: 'object',
			properties: { title: { type: 'string' }, description: { type: 'string' }, parentId: { type: 'string' }, slug: { type: 'string', pattern: '^[a-z0-9-]+$' } },
			required: ['title'], additionalProperties: false,
		},
		run: async (args, api) => {
			const title = str(args.title);
			if (!title) return fail('title is required');
			const r = await api('POST', '/api/manual/pages', {
				title, slug: str(args.slug) || slugify(title), description: str(args.description) || null, parentId: str(args.parentId) || null,
			});
			if (!r.ok) return apiError(r, 'Creating the page');
			const page = r.data as PageRow;
			return out({ created: { id: page.id, title: page.title, slug: page.slug }, note: 'Saved to the draft. An administrator publishes it in Releases.' });
		},
	},
	{
		name: 'update_page',
		description: 'Change the title, description or slug of a page in the draft.',
		inputSchema: {
			type: 'object',
			properties: { id: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, slug: { type: 'string', pattern: '^[a-z0-9-]+$' } },
			required: ['id'], additionalProperties: false,
		},
		run: async (args, api) => {
			const body: Record<string, unknown> = {};
			for (const key of ['title', 'description', 'slug'] as const) if (typeof args[key] === 'string') body[key] = str(args[key]);
			if (!Object.keys(body).length) return fail('Nothing to change.');
			const r = await api('PATCH', `/api/manual/pages/${encodeURIComponent(str(args.id))}`, body);
			return r.ok ? out({ updated: str(args.id) }) : apiError(r, 'Updating the page');
		},
	},
	{
		name: 'add_block',
		description: 'Add a block to a page in the draft, at the end or after another block. Call list_block_types for types and config shapes.',
		inputSchema: {
			type: 'object',
			properties: { pageId: { type: 'string' }, type: { type: 'string' }, heading: { type: 'string' }, config: { type: 'object' }, afterId: { type: 'string' } },
			required: ['pageId', 'type'], additionalProperties: false,
		},
		run: async (args, api) => {
			const type = str(args.type);
			const config = blockConfig(type, args);
			if (isResult(config)) return config;
			const r = await api('POST', `/api/manual/pages/${encodeURIComponent(str(args.pageId))}/blocks`, { type, config, afterId: str(args.afterId) || undefined });
			if (!r.ok) return apiError(r, 'Adding the block');
			const block = r.data as { id: string; version: number };
			return out({ created: { id: block.id, type, version: block.version }, note: 'Saved to the draft.' });
		},
	},
	{
		name: 'update_block',
		description: 'Replace the config of a block in the draft. Pass the version from get_page_blocks; if someone changed the block meanwhile, nothing is overwritten.',
		inputSchema: {
			type: 'object',
			properties: { id: { type: 'string' }, version: { type: 'integer' }, heading: { type: 'string' }, config: { type: 'object' } },
			required: ['id', 'version', 'config'], additionalProperties: false,
		},
		run: async (args, api) => {
			const id = str(args.id);
			const current = obj(args.config);
			if (!current) return fail('config must be an object');
			const heading = str(args.heading);
			const r = await api('PATCH', `/api/manual/blocks/${encodeURIComponent(id)}`, { version: args.version, config: heading ? { ...current, heading } : current });
			if (!r.ok) return apiError(r, 'Updating the block');
			return out({ updated: id, version: (r.data as { version?: number })?.version });
		},
	},
	{
		name: 'move_block',
		description: 'Move a block on its page before or after another block.',
		inputSchema: {
			type: 'object',
			properties: { id: { type: 'string' }, beforeId: { type: 'string' }, afterId: { type: 'string' } },
			required: ['id'], additionalProperties: false,
		},
		run: async (args, api) => {
			const beforeId = str(args.beforeId); const afterId = str(args.afterId);
			if (!beforeId && !afterId) return fail('Pass beforeId or afterId.');
			const r = await api('PATCH', `/api/manual/blocks/${encodeURIComponent(str(args.id))}`, beforeId ? { beforeId } : { afterId });
			return r.ok ? out({ moved: str(args.id) }) : apiError(r, 'Moving the block');
		},
	},
	{
		name: 'list_colors',
		description: 'Palettes and colours with their ids, for editing.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		readOnly: true,
		run: async (_args, api) => {
			const [palettes, colors] = await Promise.all([api('GET', '/api/colors/palettes'), api('GET', '/api/colors')]);
			if (!palettes.ok) return apiError(palettes, 'Listing palettes');
			if (!colors.ok) return apiError(colors, 'Listing colours');
			// GET /api/colors answers { color, palette } rows
			const pick = (row: Record<string, unknown>) => {
				const c = (row.color ?? row) as Record<string, unknown>;
				return { id: c.id, name: c.name, hex: c.hex, paletteId: c.paletteId ?? null, pantoneRef: c.pantoneRef ?? null, ralRef: c.ralRef ?? null };
			};
			return out({
				palettes: (palettes.data as { id: string; name: string }[]).map(({ id, name }) => ({ id, name })),
				colors: (colors.data as Record<string, unknown>[]).map(pick),
			});
		},
	},
	{
		name: 'create_palette',
		description: 'Create a colour palette.',
		inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'], additionalProperties: false },
		run: async (args, api) => {
			const r = await api('POST', '/api/colors/palettes', { name: str(args.name) });
			if (!r.ok) return apiError(r, 'Creating the palette');
			const p = r.data as { id: string; name: string };
			return out({ created: { id: p.id, name: p.name } });
		},
	},
	{
		name: 'add_color',
		description: 'Add a colour; RGB, HSL and CMYK are derived from the HEX value.',
		inputSchema: {
			type: 'object',
			properties: { name: { type: 'string' }, hex: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }, paletteId: { type: 'string' }, pantoneRef: { type: 'string' }, ralRef: { type: 'string' } },
			required: ['name', 'hex'], additionalProperties: false,
		},
		run: async (args, api) => {
			const r = await api('POST', '/api/colors', {
				name: str(args.name), hex: str(args.hex), paletteId: str(args.paletteId) || null,
				pantoneRef: str(args.pantoneRef) || null, ralRef: str(args.ralRef) || null,
			});
			if (!r.ok) return apiError(r, 'Adding the colour');
			const c = r.data as { id: string; name: string; hex: string };
			return out({ created: { id: c.id, name: c.name, hex: c.hex } });
		},
	},
	{
		name: 'update_color',
		description: 'Change a colour. Changing the name or HEX changes exported tokens that integrations may use, so only do it when asked.',
		inputSchema: {
			type: 'object',
			properties: { id: { type: 'string' }, name: { type: 'string' }, hex: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }, paletteId: { type: 'string' }, pantoneRef: { type: 'string' }, ralRef: { type: 'string' } },
			required: ['id'], additionalProperties: false,
		},
		run: async (args, api) => {
			const body: Record<string, unknown> = {};
			for (const key of ['name', 'hex', 'paletteId', 'pantoneRef', 'ralRef'] as const) if (typeof args[key] === 'string') body[key] = str(args[key]);
			if (!Object.keys(body).length) return fail('Nothing to change.');
			const r = await api('PATCH', `/api/colors/${encodeURIComponent(str(args.id))}`, body);
			return r.ok ? out({ updated: str(args.id) }) : apiError(r, 'Updating the colour');
		},
	},
	{
		name: 'list_text_styles',
		description: 'Fonts and their text styles with ids, for editing.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		readOnly: true,
		run: async (_args, api) => {
			const fonts = await api('GET', '/api/typography/fonts');
			if (!fonts.ok) return apiError(fonts, 'Listing fonts');
			const list = (Array.isArray(fonts.data) ? fonts.data : []) as { id: string; name: string }[];
			const styled = await Promise.all(list.map(async (f) => {
				const s = await api('GET', `/api/typography/fonts/${encodeURIComponent(f.id)}/styles`);
				return { id: f.id, name: f.name, styles: s.ok ? s.data : [] };
			}));
			return out(styled);
		},
	},
	{
		name: 'add_text_style',
		description: 'Add a text style to a font. Size in px, tracking in em, theme universal, light or dark.',
		inputSchema: {
			type: 'object',
			properties: {
				fontId: { type: 'string' }, name: { type: 'string' }, tag: { type: 'string' }, size: { type: 'number' }, lineHeight: { type: 'number' },
				tracking: { type: 'number' }, weight: { type: 'integer' }, theme: { type: 'string', enum: ['universal', 'light', 'dark'] },
			},
			required: ['fontId', 'name'], additionalProperties: false,
		},
		run: async (args, api) => {
			const { fontId, ...rest } = args;
			const r = await api('POST', `/api/typography/fonts/${encodeURIComponent(str(fontId))}/styles`, rest);
			if (!r.ok) return apiError(r, 'Adding the text style');
			const s = r.data as { id: string; name: string };
			return out({ created: { id: s.id, name: s.name } });
		},
	},
	{
		name: 'update_text_style',
		description: 'Change a text style of a font.',
		inputSchema: {
			type: 'object',
			properties: {
				fontId: { type: 'string' }, id: { type: 'string' }, name: { type: 'string' }, tag: { type: 'string' }, size: { type: 'number' }, lineHeight: { type: 'number' },
				tracking: { type: 'number' }, weight: { type: 'integer' }, theme: { type: 'string', enum: ['universal', 'light', 'dark'] },
			},
			required: ['fontId', 'id'], additionalProperties: false,
		},
		run: async (args, api) => {
			const { fontId, id, ...rest } = args;
			if (!Object.keys(rest).length) return fail('Nothing to change.');
			const r = await api('PATCH', `/api/typography/fonts/${encodeURIComponent(str(fontId))}/styles/${encodeURIComponent(str(id))}`, rest);
			return r.ok ? out({ updated: str(id) }) : apiError(r, 'Updating the text style');
		},
	},
];

export const WRITE_TOOL_LIST = WRITE_TOOLS.map(({ name, description, inputSchema, readOnly }) => ({
	name, description, inputSchema,
	annotations: readOnly ? { readOnlyHint: true } : { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
}));
