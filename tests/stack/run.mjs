/**
 * Stack tests: the acceptance scenarios of docs/review-2026-12-13/03-cil.md
 * that need the whole installation — app, worker, PostgreSQL, Redis and Caddy
 * in real containers, looked after with the real ./brandywine CLI.
 *
 *   node tests/stack/run.mjs [--build] [acceptance] [upgrade] [performance]
 *
 * Each suite uses its own throwaway Compose project, volumes, ports and
 * folder, and removes them afterwards (STACK_KEEP=1 keeps them for a look).
 * No existing installation, .env or upload of this computer is touched.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildImages, dockerAvailable } from './lib.mjs';
import acceptance from './acceptance.mjs';
import performance from './performance.mjs';
import upgrade from './upgrade.mjs';

const suites = { acceptance, upgrade, performance };
const args = process.argv.slice(2);
const names = args.filter((a) => a !== '--build');
const unknown = names.filter((n) => !(n in suites));
if (unknown.length) {
	console.error(`Unknown suite: ${unknown.join(', ')}. Available: ${Object.keys(suites).join(', ')}`);
	process.exit(2);
}
if (!dockerAvailable()) {
	console.error('Docker is not running.');
	process.exit(2);
}
if (args.includes('--build')) await buildImages();

/** One suite in its own process; its output is printed when it is done. */
function runSeparately(name) {
	return new Promise((done) => {
		const child = spawn(process.execPath, [fileURLToPath(import.meta.url), name], { stdio: ['ignore', 'pipe', 'pipe'] });
		const output = [];
		child.stdout.on('data', (d) => output.push(d));
		child.stderr.on('data', (d) => output.push(d));
		child.once('exit', (code) => {
			console.log(`\n===== ${name} =====\n${Buffer.concat(output)}`);
			done(code === 0);
		});
	});
}

const selected = names.length ? names : Object.keys(suites);
let ok;
if (selected.length === 1) ok = await suites[selected[0]]();
else {
	// Response times are measured alone, after the others
	const together = selected.filter((n) => n !== 'performance');
	ok = (await Promise.all(together.map(runSeparately))).every(Boolean);
	if (selected.includes('performance')) ok = (await runSeparately('performance')) && ok;
}
process.exit(ok ? 0 : 1);
