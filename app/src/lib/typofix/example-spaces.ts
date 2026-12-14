/** Keep the example's original Unicode text and mark only the spaces that prevent wrapping. */
export function exampleParts(text: string) {
	return text.split(/([\u00a0\u202f])/).filter(Boolean).map((value) => ({
		value,
		kind: value === '\u00a0' ? 'fixed' as const : value === '\u202f' ? 'narrow' as const : null,
	}));
}
