<script lang="ts">
	import type { BlockRenderProps } from '../types';
	import { tableData } from './model';

	const { block }: BlockRenderProps = $props();
	const table = $derived(tableData(block.config));
</script>

{#if table.headers.length}
	<div class="table-wrap">
		<table class="block-table">
			{#if table.headers.some((header) => header.trim())}
				<thead><tr>{#each table.headers as h, i (i)}<th>{h}</th>{/each}</tr></thead>
			{/if}
			<tbody>
				{#each table.rows as row, rowIndex (rowIndex)}
					<tr>{#each row as cell, cellIndex (cellIndex)}<td>{cell}</td>{/each}</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}
