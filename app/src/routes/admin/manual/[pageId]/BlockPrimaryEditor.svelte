<!--
  BlockPrimaryEditor — the block's own content editor, shown inside the block
  row. The form comes from the block's Editor.svelte (src/lib/blocks/<type>);
  blocks without one get a raw JSON editor. Heading, intro and anchor are
  edited separately in BlockConfigPanel.
-->
<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import { IconCheck, IconInfoCircle } from '$lib/icons';
	import { getLocale } from '$lib/paraglide/runtime';
	import { helpArticleForBlock, helpHref } from '$lib/help/articles';
	import { getBlockDefinition, type BlockEditorBrand } from '$lib/blocks';
	import '$lib/blocks/_shared/editor-styles.css';

	type Block = { id: string; type: string; config: Record<string, unknown>; anchor: string | null };

	const { block, cfg, session, dirty = false, onUpdate, onSave, saving = false, brandColors = [], brandFonts = [], brandPalettes = [] }: Partial<BlockEditorBrand> & {
		block: Block;
		cfg: Record<string, unknown>;
		/** Changes with every new draft; the editor then starts over from `cfg` */
		session: number;
		dirty?: boolean;
		onUpdate: (newCfg: Record<string, unknown>) => void;
		onSave: () => void;
		saving?: boolean;
	} = $props();

	const definition = $derived(getBlockDefinition(block.type));
	const cs = $derived(getLocale() === 'cs');
</script>

<div class="primary-editor">
	{#if definition?.Editor}
		<!-- Remount per draft so list editors start from its config -->
		{#key session}
			<definition.Editor {block} {cfg} {onUpdate} {brandColors} {brandFonts} {brandPalettes} />
		{/key}
	{:else}
		<div class="fields">
			<p class="muted" style="font-size:.85rem">{m.be_type()} <strong>{block.type}</strong> {m.be_no_editor()}</p>
			<label class="field">
				<span>{m.be_raw_json()}</span>
				<textarea class="code-area" rows={8}
					value={JSON.stringify(cfg, null, 2)}
					oninput={e => {
						try {
							onUpdate(JSON.parse((e.target as HTMLTextAreaElement).value));
						} catch {
							// Keep the last valid configuration while the user is typing incomplete JSON.
						}
					}}
				></textarea>
			</label>
		</div>
	{/if}

	<div class="save-bar">
		<button class="btn-save" onclick={onSave} disabled={saving}>
			<IconCheck size={14} /> {saving ? m.common_saving() : m.common_save()}
		</button>
		{#if dirty && !saving}<span class="muted" role="status">{m.settings_unsaved()}</span>{/if}
		<!-- New tab: the form above keeps its unsaved changes -->
		<a class="help-link" href={helpHref(helpArticleForBlock(block.type))} target="_blank" rel="noopener">
			<IconInfoCircle size={14} stroke={1.5} />
			{cs ? 'Nápověda k bloku' : 'Help for this block'}
			<span class="sr-only">{cs ? '(otevře se v nové záložce)' : '(opens in a new tab)'}</span>
		</a>
	</div>
</div>

<style>
	.save-bar {
		padding-top: 12px;
		border-top: 1px solid var(--color-border);
		margin-top: 4px;
		display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px;
	}
	.help-link {
		display: inline-flex; align-items: center; gap: 6px; min-height: 44px;
		font-size: var(--text-sm); color: var(--color-text-secondary); text-decoration: underline;
	}
	.help-link:hover { color: var(--color-text); }
	.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.btn-save {
		display: inline-flex; align-items: center; gap: 8px;
		padding: 8px 24px;
		background: var(--color-accent); color: var(--color-accent-contrast);
		border: none; border-radius: var(--radius);
		font-size: var(--text-base); cursor: pointer; font-weight: 500;
	}
	.btn-save:hover:not(:disabled) { filter: brightness(1.1); }
	.btn-save:disabled { opacity: .6; cursor: default; }
</style>
