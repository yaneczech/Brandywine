import type { SessionUser } from '$lib/server/auth';

type User = SessionUser;

declare global {
	namespace App {
		interface Error {
			message: string;
			code?: string;
		}
		interface Locals {
			user?: User;
			paraglide?: {
				lang: 'en' | 'cs';
				textDirection: 'ltr' | 'rtl';
			};
			/** Set by hooks.server.ts on manual reads once something is published (K7). */
			release?: { id: number; schemaName: string; view: 'draft' | 'published' };
			/** The request was authenticated by a personal access token, not a session. */
			viaToken?: boolean;
			/** Name of that token, for the activity log. */
			tokenName?: string;
		}
		interface PageData {
			user?: User;
		}
	}
}

export {};
