/**
 * Copies text and says whether it worked. The async API exists only on HTTPS and
 * localhost, so an installation on plain HTTP needs the hidden-textarea fallback.
 */
export async function copyToClipboard(value: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(value);
		return true;
	} catch {
		const focused = document.activeElement;
		const textarea = document.createElement('textarea');
		textarea.value = value;
		textarea.setAttribute('readonly', '');
		textarea.style.position = 'fixed';
		textarea.style.left = '-9999px';
		// An open modal dialog makes everything outside it inert
		(focused?.closest('dialog, [role="dialog"]') ?? document.body).appendChild(textarea);
		try {
			textarea.select();
			return document.execCommand('copy');
		} catch {
			return false;
		} finally {
			textarea.remove();
			if (focused instanceof HTMLElement) focused.focus();
		}
	}
}
