import { IconList } from '$lib/icons';
import { getLocale } from '$lib/paraglide/runtime';
import { defineModule } from '../types';

// Activity log: who changed what and when. Administrators only, because it
// also records accounts and sign-ins.
export default defineModule({
	id: 'activity',
	href: '/admin/activity',
	group: 'admin',
	order: 15,
	icon: IconList,
	label: () => (getLocale() === 'cs' ? 'Aktivita' : 'Activity'),
	minRole: 'admin',
});
