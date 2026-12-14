import copy from './reader-cs.json';

const translations: Partial<Record<string, string[]>> = copy;
const CZECH_SETS = new Set(['cs-CZ-x-01', 'cs-CZ-x-02']);

/** Editorial translation of the two Czech Typofix 2.0.0 sets. Preserve upstream wording in other languages. */
export function typofixRuleCopy(
	rule: { id: number; name: string; description: string },
	language: string,
	variant: string | null | undefined,
): { name: string; description: string } {
	if (language.split('-')[0] === 'cs' && variant && CZECH_SETS.has(variant)) {
		const translated = translations[String(rule.id)];
		if (translated) return { name: translated[0], description: translated[1] };
	}
	return { name: rule.name, description: rule.description };
}
