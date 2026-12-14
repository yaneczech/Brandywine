<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import * as m from '$lib/paraglide/messages';
	import { IconInfoCircle, IconArrowRight } from '$lib/icons';
	import AuthShell from '../AuthShell.svelte';
	import PasswordField from '../PasswordField.svelte';
	const { form, data }: { form: ActionData; data: PageData } = $props();

	const systemName = $derived(data.brand?.systemName ?? 'Brandywine');
	const logoSrc    = $derived(data.brand?.logoPath ?? '/logo.svg');

	const MIN_PASSWORD = 12; // mirrors +page.server.ts

	let email = $state('');
	let password = $state('');
	let attempted = $state(false);
	let emailEl: HTMLInputElement | undefined = $state();

	const emailError = $derived.by(() => {
		if (!attempted) return '';
		if (!email.trim()) return m.auth_email_password_required();
		if (emailEl && !emailEl.validity.valid) return emailEl.validationMessage;
		return '';
	});
	const passwordError = $derived.by(() => {
		if (!attempted) return '';
		if (!password) return m.auth_email_password_required();
		if (password.length < MIN_PASSWORD) return `${m.auth_password()}: ${m.auth_password_hint()}`;
		return '';
	});

	function onSubmit(e: SubmitEvent) {
		attempted = true;
		const formEl = e.currentTarget as HTMLFormElement;
		if (!formEl.checkValidity() || password.length < MIN_PASSWORD) {
			e.preventDefault();
			(formEl.querySelector(':invalid') as HTMLElement | null)?.focus();
		}
	}
</script>

<svelte:head><title>{m.auth_setup_title()} · {systemName}</title></svelte:head>

<AuthShell {systemName} {logoSrc}>
	<header class="form-header">
		<p class="eyebrow">{systemName}</p>
		<h1>{m.auth_setup_title()}</h1>
		<p class="lede">{m.auth_setup_sub()}</p>
	</header>

	{#if form?.error}
		<div class="alert" role="alert">
			<IconInfoCircle size={18} stroke={1.5} />
			<span>{form.error}</span>
		</div>
	{/if}

	<form method="POST" class="form" novalidate onsubmit={onSubmit}>
		<div class="field">
			<label for="name">{m.auth_name()}</label>
			<input
				id="name"
				type="text"
				name="name"
				placeholder={m.auth_name_placeholder()}
				autocomplete="name"
			/>
		</div>

		<div class="field" class:has-error={!!emailError}>
			<label for="email">{m.auth_email()}</label>
			<input
				id="email"
				type="email"
				name="email"
				bind:this={emailEl}
				bind:value={email}
				placeholder={m.auth_email_placeholder()}
				required
				autocomplete="email"
				autocapitalize="off"
				spellcheck="false"
				aria-invalid={emailError ? 'true' : undefined}
				aria-describedby={emailError ? 'email-error' : undefined}
			/>
			{#if emailError}<p class="field-error" id="email-error">{emailError}</p>{/if}
		</div>

		<PasswordField
			id="password"
			name="password"
			label={m.auth_password()}
			bind:value={password}
			autocomplete="new-password"
			minlength={MIN_PASSWORD}
			hint={m.auth_password_hint()}
			error={passwordError}
		/>

		<button type="submit" class="submit-btn">
			<span>{m.auth_create_account()}</span>
			<IconArrowRight size={18} stroke={1.5} />
		</button>
	</form>
</AuthShell>
