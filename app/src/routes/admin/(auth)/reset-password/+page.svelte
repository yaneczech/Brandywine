<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import type { ActionData, PageData } from './$types';
	import { IconInfoCircle, IconCheck } from '$lib/icons';
	import AuthShell from '../AuthShell.svelte';
	import PasswordField from '../PasswordField.svelte';

	const { form, data }: { form: ActionData; data: PageData } = $props();

	const systemName = $derived(data.brand?.systemName ?? 'Brandywine');
	const logoSrc    = $derived(data.brand?.logoPath ?? '/logo.svg');

	const MIN_PASSWORD = 8; // mirrors +page.server.ts

	let password = $state('');
	let confirm = $state('');
	let attempted = $state(false);

	const passwordError = $derived(attempted && password.length < MIN_PASSWORD ? m.auth_err_password_short() : '');
	const confirmError = $derived(
		attempted && !passwordError && confirm !== password ? m.auth_err_password_mismatch() : ''
	);

	function onSubmit(e: SubmitEvent) {
		attempted = true;
		if (password.length < MIN_PASSWORD || confirm !== password) {
			e.preventDefault();
			document.getElementById(password.length < MIN_PASSWORD ? 'password' : 'confirm')?.focus();
		}
	}
</script>

<svelte:head><title>{m.auth_reset_page_title()} · {systemName}</title></svelte:head>

<AuthShell {systemName} {logoSrc}>
	{#if !data.valid}
		<header class="form-header">
			<p class="eyebrow">{systemName}</p>
			<h1>{m.auth_reset_invalid_title()}</h1>
			<p class="lede">{m.auth_reset_invalid_sub()}</p>
		</header>
		<a href="/admin/login" class="submit-btn">{m.auth_back_to_login()}</a>
	{:else}
		<header class="form-header">
			<p class="eyebrow">{systemName}</p>
			<h1>{m.auth_reset_title()}</h1>
			<p class="lede">{m.auth_reset_sub({ email: data.email ?? '' })}</p>
		</header>

		{#if form?.error}
			<div class="alert" role="alert">
				<IconInfoCircle size={18} stroke={1.5} />
				<span>{form.error}</span>
			</div>
		{/if}

		<form method="POST" class="form" novalidate onsubmit={onSubmit}>
			<input type="hidden" name="token" value={data.token} />
			<!-- Lets password managers pair the new password with the account -->
			<input type="email" name="username" value={data.email ?? ''} autocomplete="username" hidden readonly />

			<PasswordField
				id="password"
				name="password"
				label={m.auth_new_password()}
				bind:value={password}
				autocomplete="new-password"
				minlength={MIN_PASSWORD}
				placeholder={m.auth_new_password_placeholder()}
				error={passwordError}
			/>

			<PasswordField
				id="confirm"
				name="confirm"
				label={m.auth_confirm_password()}
				bind:value={confirm}
				autocomplete="new-password"
				placeholder={m.auth_confirm_password_placeholder()}
				error={confirmError}
			/>

			<button type="submit" class="submit-btn">
				<IconCheck size={18} stroke={1.5} />
				<span>{m.auth_reset_submit()}</span>
			</button>
		</form>
	{/if}

	<a href="/admin/login" class="back-link"><span aria-hidden="true">←</span> {m.auth_back_to_login()}</a>
</AuthShell>
