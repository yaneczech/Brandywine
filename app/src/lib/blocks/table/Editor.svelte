<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import type { BlockEditorProps } from '../types';
	import RowActions from '../_shared/RowActions.svelte';
	import { pasteCells, spreadsheetCells, tableData, type TableData } from './model';

	const { cfg, onUpdate }: BlockEditorProps = $props();

	// svelte-ignore state_referenced_locally
	let table = $state<TableData>(tableData(cfg));
	const columns = $derived(table.headers.length);

	function update(next: TableData) {
		table = next;
		onUpdate({ ...cfg, headers: next.headers, rows: next.rows });
	}
	const setHeader = (column: number, value: string) =>
		update({ ...table, headers: table.headers.map((h, i) => (i === column ? value : h)) });
	const setCell = (row: number, column: number, value: string) =>
		update({ ...table, rows: table.rows.map((cells, r) => (r === row ? cells.map((c, i) => (i === column ? value : c)) : cells)) });
	const addRow = () => update({
		headers: columns ? table.headers : [''],
		rows: [...table.rows, Array.from({ length: Math.max(1, columns) }, () => '')],
	});
	const addColumn = () => update({ headers: [...table.headers, ''], rows: table.rows.map((cells) => [...cells, '']) });
	const removeColumn = (column: number) => update({
		headers: table.headers.filter((_, i) => i !== column),
		rows: columns === 1 ? [] : table.rows.map((cells) => cells.filter((_, i) => i !== column)),
	});

	// A single value pastes as usual; a spreadsheet selection fills the cells around
	function onPaste(event: ClipboardEvent, row: number, column: number) {
		const clipboard = event.clipboardData?.getData('text/plain') ?? '';
		if (!/[\t\n]/.test(clipboard.trim())) return;
		event.preventDefault();
		update(pasteCells(table, row, column, spreadsheetCells(clipboard)));
	}
</script>

<div class="fields">
	{#if columns}
		<div class="table-scroll">
			<table class="table-edit">
				<thead>
					<tr>
						{#each table.headers as header, c (c)}
							<th>
								<div class="col-head">
									<input type="text" value={header} placeholder={m.be_table_header_n({ column: c + 1 })} aria-label={m.be_table_header_n({ column: c + 1 })}
										oninput={(e) => setHeader(c, e.currentTarget.value)} onpaste={(e) => onPaste(e, -1, c)} />
									<button type="button" class="btn-ghost sm danger" onclick={() => removeColumn(c)}
										aria-label={m.be_table_remove_column({ column: c + 1 })} title={m.be_table_remove_column({ column: c + 1 })}>✕</button>
								</div>
							</th>
						{/each}
						<td></td>
					</tr>
				</thead>
				<tbody>
					{#each table.rows as cells, r (r)}
						<tr>
							{#each cells as cell, c (c)}
								<td>
									<input type="text" value={cell} aria-label={m.be_table_cell_n({ row: r + 1, column: c + 1 })}
										oninput={(e) => setCell(r, c, e.currentTarget.value)} onpaste={(e) => onPaste(e, r, c)} />
								</td>
							{/each}
							<td><RowActions items={table.rows} index={r} onChange={(rows) => update({ ...table, rows })} row /></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="muted hint">{m.be_table_paste_hint()}</p>
	{/if}
	<div class="table-add">
		<button type="button" class="btn-add" onclick={addRow}>{m.be_table_add_row()}</button>
		<button type="button" class="btn-add" onclick={addColumn}>{m.be_table_add_column()}</button>
	</div>
</div>

<style>
	.table-scroll { overflow-x: auto; }
	.table-edit { width: 100%; border-collapse: separate; border-spacing: 0 4px; }
	.table-edit th, .table-edit td { padding: 0 4px 0 0; text-align: left; font-weight: 400; }
	.table-edit th, .table-edit tbody td:not(:last-child) { min-width: 140px; }
	.table-edit tr > td:last-child { width: 1%; white-space: nowrap; }
	.col-head { display: flex; align-items: center; }
	.table-edit thead input { font-weight: 500; }
	.hint { margin: 0; font-size: var(--text-sm); }
	.table-add { display: flex; gap: 8px; }
	.table-add .btn-add { flex: 1; }
</style>
