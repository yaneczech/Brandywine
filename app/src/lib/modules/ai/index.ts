import { IconSparkles } from '$lib/icons';
import { getLocale } from '$lib/paraglide/runtime';
import { defineModule } from '../types';

// Personal access tokens for AI tools that fill the manual draft over MCP.
// Editors and admins manage their own tokens.
export default defineModule({
	id: 'ai',
	href: '/admin/ai',
	group: 'assets',
	order: 40,
	icon: IconSparkles,
	label: () => (getLocale() === 'cs' ? 'Přístup pro AI' : 'AI access'),
});
