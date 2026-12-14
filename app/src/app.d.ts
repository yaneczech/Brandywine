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
		}
		interface PageData {
			user?: User;
		}
	}
}

export {};
