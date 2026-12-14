import { IconUpload } from '$lib/icons';
import { getLocale } from '$lib/paraglide/runtime';
import { defineModule } from '../types';

// Editors may read the state of the draft and the releases; only administrators
// publish and roll back (enforced in routes/admin/releases/+page.server.ts).
export default defineModule({
	id: 'releases',
	href: '/admin/releases',
	group: 'assets',
	order: 30,
	icon: IconUpload,
	label: () => (getLocale() === 'cs' ? 'Vydání' : 'Releases'),
});
