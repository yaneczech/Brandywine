export type TableData = { headers: string[]; rows: string[][] };

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/** A table block's cells as a full rectangle: every row and the header have the same width. */
export function tableData(config: Record<string, unknown>): TableData {
	const headers = Array.isArray(config.headers) ? config.headers.map(text) : [];
	const rows = (Array.isArray(config.rows) ? config.rows : []).map((row) => (Array.isArray(row) ? row.map(text) : []));
	return rectangle(headers, rows);
}

function rectangle(headers: string[], rows: string[][]): TableData {
	const width = Math.max(headers.length, ...rows.map((row) => row.length));
	const pad = (cells: string[]) => Array.from({ length: width }, (_, i) => cells[i] ?? '');
	return { headers: pad(headers), rows: rows.map(pad) };
}

/** Cells copied from a spreadsheet: tabs between columns, line breaks between rows. */
export function spreadsheetCells(clipboard: string): string[][] {
	return clipboard.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((line) => line.split('\t').map((cell) => cell.trim()));
}

/** Writes pasted cells from one position on; row -1 is the header. The table grows as needed. */
export function pasteCells(table: TableData, row: number, column: number, cells: string[][]): TableData {
	const lines = [table.headers, ...table.rows].map((line) => [...line]);
	cells.forEach((line, r) => {
		const target = (lines[row + 1 + r] ??= []);
		line.forEach((cell, c) => {
			while (target.length < column + c) target.push('');
			target[column + c] = cell;
		});
	});
	return rectangle(lines[0], lines.slice(1));
}
