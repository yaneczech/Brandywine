import { resolve } from 'path';
import { UPLOAD_DIR } from '../env.js';

const RESOLVED_UPLOAD_DIR = resolve(UPLOAD_DIR);

/** Absolute path of an upload; throws when the relative path escapes UPLOAD_DIR */
export function safeJoin(relativePath: string): string {
	const full = resolve(UPLOAD_DIR, relativePath);
	if (!full.startsWith(RESOLVED_UPLOAD_DIR + '/') && full !== RESOLVED_UPLOAD_DIR) {
		throw new Error(`Path traversal attempt: ${relativePath}`);
	}
	return full;
}

/**
 * Path of a derived output next to `source`: the extension (if any) is
 * replaced by `suffix`. Never returns the source itself, so a processor
 * cannot overwrite or later delete the original upload.
 */
export function derivedPath(source: string, suffix: string): string {
	if (!suffix) throw new Error('Derived output needs a suffix');
	const stem = source.replace(/(\.[^./\\]+)$/, '');
	const out = `${stem}${suffix}`;
	if (out === source) throw new Error(`Refusing to write over the original: ${source}`);
	return out;
}
