<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import * as m from '$lib/paraglide/messages';
	import { IconInfoCircle, IconArrowRight, IconCheck } from '$lib/icons';
	import AuthShell from '../AuthShell.svelte';
	import PasswordField from '../PasswordField.svelte';
	const { form, data }: { form: ActionData; data: PageData } = $props();

	const systemName = $derived(data.brand?.systemName ?? 'Brandywine');
	const logoSrc    = $derived(data.brand?.logoPath ?? '/logo.svg');

	// ── Sign-in validation (inline, announced; server stays authoritative)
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
	const passwordError = $derived(attempted && !password ? m.auth_email_password_required() : '');

	function onSubmit(e: SubmitEvent) {
		attempted = true;
		const formEl = e.currentTarget as HTMLFormElement;
		if (!formEl.checkValidity()) {
			e.preventDefault();
			(formEl.querySelector('[aria-invalid="true"], :invalid') as HTMLElement | null)?.focus();
		}
	}

	// ── Forgot-password inline form
	let showForgot   = $state(false);
	let forgotEmail  = $state('');
	let forgotSent   = $state(false);
	let forgotLoading = $state(false);
	let forgotError  = $state('');

	async function sendReset(e?: SubmitEvent) {
		e?.preventDefault();
		if (!forgotEmail.trim() || forgotLoading) return;
		forgotLoading = true;
		forgotError = '';
		try {
			const r = await fetch('/api/auth/reset-password', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email: forgotEmail.trim().toLowerCase() })
			});
			if (r.ok) {
				forgotSent = true;
			} else if (r.status === 429) {
				forgotError = (await r.json().catch(() => null))?.message ?? m.auth_send_failed();
			} else {
				forgotError = m.auth_send_failed();
			}
		} catch {
			forgotError = m.auth_network_error();
		} finally {
			forgotLoading = false;
		}
	}

	function backToLogin() {
		showForgot = false;
		forgotSent = false;
		forgotEmail = '';
		forgotError = '';
	}
</script>

<svelte:head><title>{m.auth_login()} · {systemName}</title></svelte:head>

<AuthShell {systemName} {logoSrc}>
	{#if !showForgot}
		<header class="form-header">
			<p class="eyebrow">{systemName}</p>
			<h1>{m.auth_welcome_back()}</h1>
			<p class="lede">{m.auth_sign_in_sub({ name: systemName })}</p>
		</header>

		{#if form?.error}
			<div class="alert" role="alert">
				<IconInfoCircle size={18} stroke={1.5} />
				<span>{form.error}</span>
			</div>
		{/if}

		<form method="POST" class="form" novalidate onsubmit={onSubmit}>
			<input type="hidden" name="redirectTo" value={data.redirectTo} />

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
				autocomplete="current-password"
				error={passwordError}
			>
				{#snippet labelAside()}
					<button type="button" class="text-link" onclick={() => (showForgot = true)}>
						{m.auth_forgot_link()}
					</button>
				{/snippet}
			</PasswordField>

			<button type="submit" class="submit-btn">
				<span>{m.auth_login()}</span>
				<IconArrowRight size={18} stroke={1.5} />
			</button>
		</form>
	{:else}
		<header class="form-header">
			<p class="eyebrow">{systemName}</p>
			<h1>{m.auth_forgot_title()}</h1>
			<p class="lede">{m.auth_forgot_sub()}</p>
		</header>

		{#if forgotSent}
			<div class="success-box" role="status">
				<div class="success-icon"><IconCheck size={18} stroke={2} /></div>
				<p>{m.auth_forgot_sent({ email: forgotEmail })}</p>
			</div>
		{:else}
			{#if forgotError}
				<div class="alert" role="alert">
					<IconInfoCircle size={18} stroke={1.5} />
					<span>{forgotError}</span>
				</div>
			{/if}

			<form class="form" onsubmit={sendReset}>
				<div class="field">
					<label for="forgot-email">{m.auth_email()}</label>
					<input
						id="forgot-email"
						type="email"
						bind:value={forgotEmail}
						placeholder={m.auth_email_placeholder()}
						required
						autocomplete="email"
						autocapitalize="off"
						spellcheck="false"
					/>
				</div>
				<button type="submit" class="submit-btn" disabled={forgotLoading || !forgotEmail.trim()} aria-busy={forgotLoading}>
					<span>{forgotLoading ? m.auth_sending() : m.auth_forgot_send()}</span>
					{#if !forgotLoading}<IconArrowRight size={18} stroke={1.5} />{/if}
				</button>
			</form>
		{/if}

		<button type="button" class="back-link" onclick={backToLogin}>
			<span aria-hidden="true">←</span> {m.auth_back_to_login()}
		</button>
	{/if}
</AuthShell>
