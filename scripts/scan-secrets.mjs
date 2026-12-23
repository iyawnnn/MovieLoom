// Pre-commit / CI secret scan. Dependency-free on purpose (shortcut: a handful of well-known key shapes plus a
// generic assignment rule; swap for gitleaks if false negatives matter more than install weight).
// Usage: node scripts/scan-secrets.mjs --staged | --all | --self-test
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const RULES = [
	['Google API key', /AIza[0-9A-Za-z_-]{35}/],
	['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
	['Vercel Blob token', /vercel_blob_rw_[A-Za-z0-9_]{16,}/],
	['Private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
	[
		'Database URL with a password',
		/postgres(?:ql)?:\/\/[^\s:@/]+:(?!password\b|pass\b|\*+|<)[^\s@/]{6,}@/i
	],
	[
		'Secret-looking assignment',
		/\b(?:api[_-]?key|secret|token|password|client[_-]?secret)\b["']?\s*[:=]\s*["'][A-Za-z0-9_\-+/=]{24,}["']/i
	]
];
const BLOCKED_FILE = /(^|\/)\.env(\.(?!example$)[\w.-]+)?$/;

export function scanText(text) {
	const found = [];
	text.split(/\r?\n/).forEach((line, i) => {
		for (const [name, re] of RULES) if (re.test(line)) found.push({ name, line: i + 1 });
	});
	return found;
}

function selfTest() {
	// Fake values are assembled at runtime so this file never contains a complete secret shape.
	const fake = {
		google: 'AI' + 'za' + 'A'.repeat(35),
		github: 'gh' + 'p_' + 'a'.repeat(36),
		dburl: 'postgres://user:' + 'x9y8z7w6v5' + '@host/db',
		assign: 'api_key = "' + 'k'.repeat(30) + '"'
	};
	const ok =
		Object.values(fake).every((v) => scanText(v).length > 0) &&
		scanText('DATABASE_URL=postgres://user:password@localhost/db').length === 0 &&
		scanText('BETTER_AUTH_SECRET=').length === 0;
	console.log(ok ? 'PASS  scanner self-test' : 'FAIL  scanner self-test');
	process.exitCode = ok ? 0 : 1;
}

function main() {
	const mode = process.argv[2];
	if (mode === '--self-test') return selfTest();
	const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).split('\n').filter(Boolean);
	const files =
		mode === '--all'
			? git('ls-files')
			: git('diff', '--cached', '--name-only', '--diff-filter=ACM');
	let bad = 0;
	for (const f of files) {
		if (BLOCKED_FILE.test(f)) {
			console.error(`BLOCKED  ${f} is an env file`);
			bad++;
			continue;
		}
		if (/\.(png|jpe?g|webp|ico|woff2?|lock|yaml)$/.test(f) || f === 'pnpm-lock.yaml') continue;
		let text;
		try {
			text =
				mode === '--all'
					? readFileSync(f, 'utf8')
					: execFileSync('git', ['show', `:${f}`], { encoding: 'utf8', maxBuffer: 1 << 26 });
		} catch {
			continue;
		}
		for (const hit of scanText(text)) {
			console.error(`SECRET?  ${f}:${hit.line}  ${hit.name}`);
			bad++;
		}
	}
	console.log(
		bad
			? `FAIL  ${bad} finding(s) in ${files.length} file(s)`
			: `PASS  no secrets found in ${files.length} file(s)`
	);
	process.exitCode = bad ? 1 : 0;
}
main();
