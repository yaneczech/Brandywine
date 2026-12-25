/**
 * @font-face rules for uploaded brand fonts. Shared by the manual's own
 * typefaces (server/manual-fonts.ts) and the type blocks (BrandFontFaces):
 * both can declare the same family on one page, so the rules must agree.
 */
type Axis = { tag: string; min: number; max: number };
type FaceFont = { name: string; weights: number[] | null; isVariable: boolean | null; variableAxes?: Axis[] | null };
type FaceFile = { originalName: string; storagePath: string; format: string; isVariable: boolean | null; axes?: Axis[] | null };

const FORMAT: Record<string, string> = {
	woff2: 'woff2',
	woff: 'woff',
	ttf: 'truetype',
	otf: 'opentype',
	eot: 'embedded-opentype'
};

// Ordered so compound names win over their parts ("SemiBold" before "Bold")
const WEIGHT_NAMES: [RegExp, number][] = [
	[/(extra|ultra)[-_ ]?light/i, 200],
	[/(semi|demi)[-_ ]?bold/i, 600],
	[/(extra|ultra)[-_ ]?bold/i, 800],
	[/hairline|thin/i, 100],
	[/light/i, 300],
	[/medium/i, 500],
	[/bold/i, 700],
	[/black|heavy/i, 900],
	[/regular|book|normal|roman/i, 400]
];

export function cssQuoted(value: string): string {
	// "<" is escaped too: the rules are inlined in a <style> element
	return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/</g, '\\3c ').replace(/[\r\n\f]/g, ' ');
}

function fileUrl(storagePath: string): string {
	return `/uploads/${storagePath.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/')}`;
}

/** Weights a variable file covers: its axis, or the declared weights while no axis was entered. */
function variableWeight(file: FaceFile, font: FaceFont): string | null {
	const axes = file.isVariable && file.axes?.length ? file.axes : font.isVariable ? font.variableAxes : null;
	const wght = axes?.find((a) => a.tag === 'wght');
	if (wght) return `${Math.round(wght.min)} ${Math.round(wght.max)}`;
	const declared = font.isVariable ? (font.weights ?? []) : [];
	return declared.length > 1 ? `${Math.min(...declared)} ${Math.max(...declared)}` : null;
}

function staticWeight(file: FaceFile, font: FaceFont): number {
	const name = file.originalName.replace(/\.[a-z0-9]+$/i, '');
	for (const [re, weight] of WEIGHT_NAMES) if (re.test(name)) return weight;
	const declared = font.weights ?? [];
	return declared.length === 1 ? declared[0] : 400;
}

/** One rule per uploaded file, with the weight and style that file contains. */
export function fontFaces(font: FaceFont, files: FaceFile[]): string {
	const family = cssQuoted(font.name);
	return files
		.filter((f) => FORMAT[f.format])
		.map((f) => {
			const src = `url('${cssQuoted(fileUrl(f.storagePath))}') format('${FORMAT[f.format]}')`;
			const italic = /italic|oblique/i.test(f.originalName);
			const weight = variableWeight(f, font) ?? String(staticWeight(f, font));
			return `@font-face { font-family: '${family}'; src: ${src}; font-weight: ${weight}; font-style: ${italic ? 'italic' : 'normal'}; font-display: swap; }`;
		})
		.join('\n');
}
