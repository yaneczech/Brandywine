import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import NamingRender from '../../src/lib/blocks/naming/Render.svelte';
import ChartRender from '../../src/lib/blocks/chart/Render.svelte';
import { chartEntries } from '../../src/lib/blocks/chart/data';
import TableRender from '../../src/lib/blocks/table/Render.svelte';
import { pasteCells, spreadsheetCells, tableData } from '../../src/lib/blocks/table/model';
import { gridFormatLabel, gridSpec } from '../../src/lib/blocks/grid/model';
import { wcagContrast } from '../../src/lib/blocks/_shared/color';
import colorRatio from '../../src/lib/blocks/color_ratio';
import cards from '../../src/lib/blocks/cards';
import type { BlockMarkdownContext, BlockRenderProps } from '../../src/lib/blocks/types';

const props = (type: string, config: Record<string, unknown>) =>
	({ block: { id: type, type, config, enabled: true, anchor: null }, data: {} }) as unknown as BlockRenderProps;

describe('naming block', () => {
	it('shows what its editor saves', () => {
		const { body } = render(NamingRender, { props: props('naming', { content: [{ type: 'text', html: '<p>Write Brandywine</p>' }] }) });
		expect(body).toContain('Write Brandywine');
	});
	it('still shows the text of older blocks', () => {
		const { body } = render(NamingRender, { props: props('naming', { markdown: 'Old text' }) });
		expect(body).toContain('Old text');
	});
});

describe('chart block', () => {
	it('reads percent signs, decimal commas and colons in labels', () => {
		expect(chartEntries('Calm: 80%\nTone: warm: 42,5\nOver: 140')).toEqual([
			{ label: 'Calm', value: 80 }, { label: 'Tone: warm', value: 42.5 }, { label: 'Over', value: 100 },
		]);
	});
	it('leaves out lines without a number', () => {
		expect(chartEntries('Calm\nBold: high\nWarm:')).toEqual([]);
	});
	it('draws the radar only from three values up', () => {
		expect(render(ChartRender, { props: props('chart', { data: 'A: 1\nB: 2' }) }).body).not.toContain('<svg');
		expect(render(ChartRender, { props: props('chart', { data: 'A: 1\nB: 2\nC: 3%' }) }).body).toContain('<svg');
	});
});

describe('table block', () => {
	it('keeps commas inside cells and evens out short rows', () => {
		expect(tableData({ headers: ['Name', 'Size'], rows: [['Line', '1,5 mm'], ['Dot']] })).toEqual({
			headers: ['Name', 'Size'], rows: [['Line', '1,5 mm'], ['Dot', '']],
		});
	});
	it('shows a table without headers', () => {
		const { body } = render(TableRender, { props: props('table', { rows: [['Only a cell']] }) });
		expect(body).toContain('Only a cell');
		expect(body).not.toContain('<thead');
	});
	it('fills cells from a spreadsheet selection and grows', () => {
		const pasted = pasteCells({ headers: ['A'], rows: [['1']] }, 0, 1, spreadsheetCells('x\ty\r\nz\t1,5\r\n'));
		expect(pasted).toEqual({ headers: ['A', '', ''], rows: [['1', 'x', 'y'], ['', 'z', '1,5']] });
	});
});

describe('grid block', () => {
	it('draws an untouched web grid wide, not turned upright', () => {
		expect(gridSpec({})).toMatchObject({ medium: 'web', width: 1280, height: 720, margin: 40, unit: 'px' });
	});
	it('uses the defaults its editor shows for print and social media', () => {
		expect(gridSpec({ medium: 'print' })).toMatchObject({ format: 'A4', width: 210, height: 297, margin: 20, unit: 'mm' });
		expect(gridSpec({ medium: 'social' })).toMatchObject({ format: 'square', width: 1000, height: 1000 });
	});
	it('ignores a format left over from another medium', () => {
		const spec = gridSpec({ medium: 'social', format: 'A4', orientation: 'landscape' });
		expect(gridFormatLabel(spec)).toBe('1 : 1');
	});
	it('turns A3 by its orientation', () => {
		expect(gridSpec({ medium: 'print', format: 'A3' })).toMatchObject({ width: 297, height: 420 });
		expect(gridSpec({ medium: 'print', format: 'A3', orientation: 'landscape' })).toMatchObject({ width: 420, height: 297 });
	});
});

describe('colours and export', () => {
	it('never rounds a failing contrast up to a passing one', () => {
		// #777777 on white is 4.478
		expect(wcagContrast('#777777', '#ffffff')).toBe(4.4);
	});
	const context = {
		str: (v: unknown) => (typeof v === 'string' ? v.trim() : ''),
		arr: (v: unknown) => (Array.isArray(v) ? v : []),
		abs: (v: string) => `https://brand.example${v}`,
		colors: [],
	} as unknown as BlockMarkdownContext;
	it('exports ratio colours given only by their code', () => {
		expect(colorRatio.toMarkdown?.({ items: [{ hex: '#336699', label: 'Guest blue', percent: 30 }] }, context)).toBe('- Guest blue (#336699): 30 %');
	});
	it('exports the images of cards', () => {
		expect(cards.toMarkdown?.({ cards: [{ title: 'A', description: 'b', imageUrl: '/uploads/a.png' }] }, context)).toBe('- **A** — b (image: https://brand.example/uploads/a.png)');
	});
});
