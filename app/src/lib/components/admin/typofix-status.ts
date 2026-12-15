/**
 * Whether Typofix checking runs for the manual language. One request per page
 * load, shared by every rich-text editor on the page. Any failure hides the
 * check rather than showing a button that cannot help.
 */
let pending: Promise<boolean> | null = null;

export function typofixAvailable(): Promise<boolean> {
	pending ??= fetch('/api/typofix/check')
		.then((res) => (res.ok ? res.json() : null))
		.then((body: { status?: string } | null) => body?.status === 'active')
		.catch(() => false);
	return pending;
}

/** After the Typofix settings change, the next editor asks again. */
export function resetTypofixAvailability(): void {
	pending = null;
}
