/**
 * Defaults of a layout grid. The editor, the manual and the Markdown export
 * read them here, so an untouched field means the same everywhere.
 */
const FORMATS: Record<string, string[]> = { print: ['A4', 'A3', 'A5', 'Letter'], social: ['square', 'story'], web: ['web'] };

/** Page sizes in the medium's units, as they stand by default */
const SIZES: Record<string, [number, number]> = {
	A4: [210, 297], A3: [297, 420], A5: [148, 210], Letter: [216, 279], square: [1000, 1000], story: [1000, 1778],
};

export function gridSpec(config: Record<string, unknown>) {
	const medium = String(config.medium || 'web');
	const print = medium === 'print';
	const formats = FORMATS[medium] ?? FORMATS.web;
	// A format left over from another medium does not count
	const format = formats.includes(String(config.format)) ? String(config.format) : formats[0];
	const landscape = print && config.orientation === 'landscape';
	const maxWidth = Number(config.maxWidth) || 1280;
	const [width, height] = SIZES[format] ?? [maxWidth, 720];
	const margin = Number(config.margin ?? (print ? 20 : 40));
	const side = (key: string) => (print ? Number(config[key] ?? margin) : margin);
	return {
		medium, format, landscape, maxWidth,
		unit: String(config.unit || (print ? 'mm' : 'px')),
		width: landscape ? height : width,
		height: landscape ? width : height,
		margin,
		margins: { top: side('marginTop'), right: side('marginRight'), bottom: side('marginBottom'), left: side('marginLeft') },
	};
}

/** "A4 ↕" or "9 : 16": the format as readers see it; nothing for the web */
export function gridFormatLabel({ medium, format, landscape }: ReturnType<typeof gridSpec>): string {
	if (medium === 'print') return `${format} ${landscape ? '↔' : '↕'}`;
	if (medium === 'social') return format === 'story' ? '9 : 16' : '1 : 1';
	return '';
}
