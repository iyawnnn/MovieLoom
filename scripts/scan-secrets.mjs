// Pre-commit / CI secret scan. Dependency-free on purpose (shortcut: a handful of well-known key shapes plus a
// generic assignment rule; swap for gitleaks if false negatives matter more than install weight).
// Usage: node scripts/scan-secrets.mjs --staged | --all | --self-test
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const RULES = [
	['Google API key', /AIza[0-9A-Za-z_-]{35}/],
	['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
	['Vercel Blob token', /vercel_blob_rw_[A-Za-z0-9_]{16,}/],
	['Google OAuth client secret', /GOCSPX-[A-Za-z0-9_-]{20,}/],
	['Private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
	[
		'Database URL with a password',
		/postgres(?:ql)?:\/\/[^\s:@/]+:(?!password\b|pass\b|\*+|<)[^\s@/]{6,}@/i
	],
	[
		'Secret-looking assignment',
		// Name may carry any prefix (BETTER_AUTH_SECRET, CF_API_TOKEN, clientSecret); value may be quoted or not.
		/[A-Za-z0-9_-]*(?:api[_-]?key|secret|token|password)["']?\s*[:=]\s*["']?([A-Za-z0-9_\-+/=.]{24,})/i
	]
];
// Values that are documented placeholders, not credentials (the CI workflow's dummy auth secret).
const PLACEHOLDER = /^ci-only-/i;
const BLOCKED_FILE = /(^|\/)\.env(\.(?!example$)[\w.-]+)?$/;

export function scanText(text) {
	const found = [];
	text.split(/\r?\n/).forEach((line, i) => {
		for (const [name, re] of RULES) {
			const m = re.exec(line);
			if (m && !(m[1] && PLACEHOLDER.test(m[1]))) found.push({ name, line: i + 1 });
		}
	});
	return found;
}

function selfTest() {
	// Fake values are assembled at runtime so this file never contains a complete secret shape.
	const fake = {
		google: 'AI' + 'za' + 'A'.repeat(35),
		github: 'gh' + 'p_' + 'a'.repeat(36),
		dburl: 'postgres://user:' + 'x9y8z7w6v5' + '@host/db',
		assign: 'api_key = "' + 'k'.repeat(30) + '"',
		authUnquoted: 'BETTER_AUTH_' + 'SECRET=' + 'z'.repeat(32),
		googleQuoted: 'GOOGLE_CLIENT_' + 'SECRET: "' + 'y'.repeat(30) + '"',
		camelQuoted: 'client' + 'Secret: "' + 'w'.repeat(30) + '"',
		gocspx: 'GOC' + 'SPX-' + 'v'.repeat(24),
		cfUnquoted: 'CF_API_' + 'TOKEN=' + 'x'.repeat(40)
	};
	const ok =
		Object.values(fake).every((v) => scanText(v).length > 0) &&
		scanText('DATABASE_URL=postgres://user:password@localhost/db').length === 0 &&
		scanText('BETTER_AUTH_SECRET=').length === 0 &&
		scanText('BETTER_AUTH_SECRET: ci-only-placeholder-0123456789abcdef').length === 0;
	console.log(ok ? 'PASS  scanner self-test' : 'FAIL  scanner self-test');
	process.exitCode = ok ? 0 : 1;
}

function main() {
	const mode = process.argv[2];
	if (mode === '--self-test') return selfTest();
	const git = (...a) =>
		execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 26 })
			.split('\0')
			.filter(Boolean);
	// Each entry is [label, path, read()]. --range scans the files every commit in the range touched, so a
	// secret that was added and removed within the range is still found.
	let entries;
	if (mode === '--all') {
		entries = git('ls-files', '-z').map((f) => [f, f, () => readFileSync(f, 'utf8')]);
	} else if (mode === '--range') {
		const range = process.argv[3];
		if (!range) throw new Error('usage: --range <rev-range>, e.g. origin/main..HEAD');
		const commits = git('rev-list', '-z', range);
		entries = commits.flatMap((c) => {
			// -m: a merge commit is diffed against each parent (plain diff-tree lists nothing for merges); dedupe the paths.
			const paths = git(
				'diff-tree',
				'-m',
				'-r',
				'--no-commit-id',
				'--name-only',
				'-z',
				'--no-renames',
				'--diff-filter=ACMT',
				'--root',
				c
			);
			return [...new Set(paths)].map((f) => [
				`${c.slice(0, 7)}:${f}`,
				f,
				() => git('show', `${c}:${f}`).join('\0')
			]);
		});
		console.log(`range ${range}: ${commits.length} commit(s)`);
	} else {
		const staged = git(
			'diff',
			'--cached',
			'--name-only',
			'-z',
			'--no-renames',
			'--diff-filter=ACMT'
		);
		entries = staged.map((f) => [
			f,
			f,
			() => execFileSync('git', ['show', `:${f}`], { encoding: 'utf8', maxBuffer: 1 << 26 })
		]);
	}
	let bad = 0;
	for (const [label, f, read] of entries) {
		if (BLOCKED_FILE.test(f)) {
			console.error(`BLOCKED  ${label} is an env file`);
			bad++;
			continue;
		}
		if (/\.(png|jpe?g|webp|ico|woff2?)$/.test(f) || f === 'pnpm-lock.yaml') continue;
		let text;
		try {
			text = read();
		} catch (e) {
			console.error(`UNREADABLE  ${label}: cannot scan (${e.code ?? e.message})`);
			bad++;
			continue;
		}
		for (const hit of scanText(text)) {
			console.error(`SECRET?  ${label}:${hit.line}  ${hit.name}`);
			bad++;
		}
	}
	console.log(
		bad
			? `FAIL  ${bad} finding(s) in ${entries.length} file version(s)`
			: `PASS  no secrets found in ${entries.length} file version(s)`
	);
	process.exitCode = bad ? 1 : 0;
}
main();
