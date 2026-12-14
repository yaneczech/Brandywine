<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as m from '$lib/paraglide/messages';
	import { IconEye, IconEyeOff } from '$lib/icons';

	let {
		id,
		name,
		label,
		value = $bindable(''),
		autocomplete = 'current-password',
		minlength,
		required = true,
		placeholder,
		hint,
		error = '',
		labelAside
	}: {
		id: string;
		name: string;
		label: string;
		value?: string;
		autocomplete?: 'current-password' | 'new-password';
		minlength?: number;
		required?: boolean;
		placeholder?: string;
		hint?: string;
		error?: string;
		labelAside?: Snippet;
	} = $props();

	let visible = $state(false);
	const describedBy = $derived(error ? `${id}-error` : hint ? `${id}-hint` : undefined);
</script>

<div class="field" class:has-error={!!error}>
	<div class="field-label-row">
		<label for={id}>{label}</label>
		{@render labelAside?.()}
	</div>
	<div class="password-wrap">
		<input
			{id}
			{name}
			type={visible ? 'text' : 'password'}
			bind:value
			{autocomplete}
			{minlength}
			{required}
			{placeholder}
			autocapitalize="off"
			spellcheck="false"
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={describedBy}
		/>
		<button
			type="button"
			class="reveal-btn"
			aria-controls={id}
			aria-pressed={visible}
			aria-label={`${visible ? m.common_hide() : m.common_show()}: ${label}`}
			onclick={() => (visible = !visible)}
		>
			{#if visible}<IconEyeOff size={18} />{:else}<IconEye size={18} />{/if}
			<span class="reveal-text" aria-hidden="true">{visible ? m.common_hide() : m.common_show()}</span>
		</button>
	</div>
	{#if error}
		<p class="field-error" id="{id}-error">{error}</p>
	{:else if hint}
		<p class="field-hint" id="{id}-hint">{hint}</p>
	{/if}
</div>
