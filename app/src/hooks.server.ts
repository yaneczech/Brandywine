import { sequence } from '@sveltejs/kit/hooks';
import type { Handle } from '@sveltejs/kit';
import { paraglideMiddleware } from '$lib/paraglide/server';
import { baseLocale, getTextDirection, locales } from '$lib/paraglide/runtime';
import { getSession } from '$server/auth';
import { userForApiToken } from '$server/api-tokens';
import { bearerToken, tokenAllows } from '$server/api-tokens-core';
import { checkRateLimits, clientAddress, RATE_LIMITS } from '$server/rate-limit';
import { auditApiChange } from '$server/audit';
import { db, withContentSchema } from '$lib/db';
import { currentRelease, ensureReleaseAligned } from '$lib/server/releases';
import { RELEASE_VIEW_COOKIE, isReleaseReadPath, releaseBannerHtml, releaseViewFor } from '$lib/server/releases/scope';
import { brandSettings } from '$lib/db/schema';
import { eq } from 'drizzle-orm';
import { getLangCache, setLangCache } from '$lib/server/lang-cache';
import { activeRuntimePlugins } from '$lib/server/runtime-plugins';

type LanguageTag = (typeof locales)[number];

const LANG_COOKIE_NAME = 'paraglide_lang';
const DEFAULT_LANGUAGE: LanguageTag = 'en';

function isAdminRoute(pathname: string) {
	return pathname === '/admin' || pathname.startsWith('/admin/');
}

function isPublicManualRoute(pathname: string) {
	return !isAdminRoute(pathname) &&
		pathname !== '/api' && !pathname.startsWith('/api/') &&
		pathname !== '/uploads' && !pathname.startsWith('/uploads/');
}

function languageFromCookie(event: Parameters<Handle>[0]['event']): LanguageTag {
	const cookieLang = event.cookies.get(LANG_COOKIE_NAME);
	return cookieLang && (locales as readonly string[]).includes(cookieLang) ? (cookieLang as LanguageTag) : DEFAULT_LANGUAGE;
}

async function manualContentLanguage(): Promise<LanguageTag> {
	const cached = getLangCache();
	if (cached) return cached as LanguageTag;

	const [settings] = await db
		.select({ defaultLanguage: brandSettings.defaultLanguage })
		.from(brandSettings)
		.where(eq(brandSettings.id, 1));

	const lang: LanguageTag = locales.includes(settings?.defaultLanguage as LanguageTag) ? (settings!.defaultLanguage as LanguageTag) : baseLocale;
	setLangCache(lang);
	return lang;
}

const languageHandle: Handle = async ({ event, resolve }) => {
	return paraglideMiddleware(event.request, async ({ request, locale }) => {
		event.request = request;
		const lang = isPublicManualRoute(event.url.pathname)
			? await manualContentLanguage()
			: (locales.includes(locale) ? locale : languageFromCookie(event)) as LanguageTag;
		const textDirection = getTextDirection(lang);
		event.locals.paraglide = { lang, textDirection };

		const response = await resolve(event, {
			transformPageChunk: ({ html }) => html
				.replace('%lang%', lang)
				.replace('%dir%', textDirection)
		});
		response.headers.append('Vary', 'Cookie');
		return response;
	});
};

const authHandle: Handle = async ({ event, resolve }) => {
	const sessionId = event.cookies.get('session');
	if (sessionId) {
		event.locals.user = await getSession(sessionId) ?? undefined;
	}
	// Personal access token (AI tools over MCP): only when there is no session,
	// and only on the routes api-tokens-core allows
	const token = event.locals.user ? null : bearerToken(event.request.headers.get('authorization'));
	if (token) {
		const found = await userForApiToken(token);
		if (!found) {
			const limit = await checkRateLimits([[RATE_LIMITS.apiTokenByIp, [clientAddress(event)]]]);
			const status = limit.ok ? 401 : 429;
			return new Response(JSON.stringify({ message: limit.ok ? 'Invalid, expired or revoked token' : 'Too many attempts' }), {
				status,
				headers: {
					'Content-Type': 'application/json',
					'WWW-Authenticate': 'Bearer',
					...(limit.ok ? {} : { 'Retry-After': String(limit.retryAfter) }),
				},
			});
		}
		if (!tokenAllows(event.request.method, event.url.pathname)) {
			return new Response(JSON.stringify({ message: 'A personal access token cannot be used here' }), {
				status: 403,
				headers: { 'Content-Type': 'application/json' },
			});
		}
		event.locals.user = found.user;
		event.locals.viaToken = true;
		event.locals.tokenName = found.tokenName;
	}
	return resolve(event);
};

// Activity log: every successful change through the API, with the difference
const auditHandle: Handle = async ({ event, resolve }) => auditApiChange(event, () => resolve(event));

// Runtime plugins (Admin → Plugins) register their blocks before anything
// reads the block registry; loaded once, then cached until a plugin changes.
const pluginsHandle: Handle = async ({ event, resolve }) => {
	await activeRuntimePlugins();
	return resolve(event);
};

// K7: once something is published, manual reads (pages, uploads, llms.txt,
// Markdown, tokens, exports, MCP) run in one transaction whose search_path
// puts the current release schema first, so a response never mixes releases.
// Admins and editors preview the draft unless they switched to the published
// view. Accounts, sessions and access settings are not part of a release and
// are read live (the session lookup above already ran on `public`).
const releaseHandle: Handle = async ({ event, resolve }) => {
	const { pathname } = event.url;
	if (!isReleaseReadPath(pathname, event.request.method)) return resolve(event);

	const current = await currentRelease();
	if (!current) return resolve(event);

	const view = releaseViewFor(event.locals.user, event.cookies.get(RELEASE_VIEW_COOKIE));
	event.locals.release = { id: current.id, schemaName: current.schemaName, view };

	const maintainer = event.locals.user?.role === 'admin' || event.locals.user?.role === 'editor';
	const options = {
		transformPageChunk: ({ html }: { html: string }) => maintainer && html.includes('</body>')
			? html.replace('</body>', `${releaseBannerHtml(event.locals.paraglide?.lang, view, current.id)}</body>`)
			: html
	};

	if (view === 'draft') return resolve(event, options);
	await ensureReleaseAligned(current.schemaName);
	return withContentSchema(current.schemaName, async () => await resolve(event, options));
};

export const handle: Handle = sequence(pluginsHandle, languageHandle, authHandle, auditHandle, releaseHandle);
