<!--
  UnsavedGuard — asks before unsaved changes are lost. While `dirty`, it holds
  back navigation inside the app, lets the browser ask before the page closes,
  and guards any other step wrapped in `run`.
-->
<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import { beforeNavigate, goto } from '$app/navigation';
	import ConfirmDialog from './ConfirmDialog.svelte';

	const { dirty }: { dirty: boolean } = $props();

	let pending = $state<(() => void) | null>(null);
	let leaving = false;

	/** Runs the step at once, or after the person agrees to lose the changes */
	export function run(step: () => void) {
		if (dirty) pending = step;
		else step();
	}

	beforeNavigate((navigation) => {
		// The browser asks by itself when the page closes, reloads or unloads
		if (navigation.type === 'leave') {
			if (dirty && !leaving) navigation.cancel();
			leaving = false;
			return;
		}
		if (!dirty || leaving) return;
		const to = navigation.to?.url;
		if (!to) return;
		const { willUnload } = navigation;
		if (!willUnload && to.pathname === navigation.from?.url.pathname) return;
		navigation.cancel();
		pending = () => {
			leaving = true;
			// Links out of the app load a whole new page, which `goto` refuses
			if (willUnload) location.assign(to);
			else void goto(to).finally(() => (leaving = false));
		};
	});
</script>

<ConfirmDialog
	open={!!pending}
	title={m.unsaved_title()}
	description={m.unsaved_body()}
	confirmLabel={m.unsaved_discard()}
	cancelLabel={m.unsaved_stay()}
	onCancel={() => (pending = null)}
	onConfirm={() => { const step = pending; pending = null; step?.(); }}
/>
