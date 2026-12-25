export type ChartEntry = { label: string; value: number };

/**
 * Reads the "Label: value" lines of a chart block. Values may carry a percent
 * sign or a decimal comma and are kept within 0–100. The last colon separates
 * the value, so a label may contain one. Lines without a number are left out.
 */
export function chartEntries(data: unknown): ChartEntry[] {
	return String(data ?? '').split('\n').flatMap((line) => {
		const at = line.lastIndexOf(':');
		if (at < 0) return [];
		const raw = line.slice(at + 1).replace('%', '').replace(',', '.').trim();
		const value = Number(raw);
		if (!raw || !Number.isFinite(value)) return [];
		return [{ label: line.slice(0, at).trim(), value: Math.min(100, Math.max(0, value)) }];
	});
}
