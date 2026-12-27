// Regression: `scan-secrets --range` must see a secret that exists only in a merge commit
// (merges into main are how releases happen).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const script = resolve('scripts/scan-secrets.mjs');
const dir = mkdtempSync(join(tmpdir(), 'scan-range-'));
const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
const commitAll = (msg: string) => {
	git('add', '-A');
	git('-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', msg);
};

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('scan-secrets --range', () => {
	it('finds a secret introduced only by a merge commit', () => {
		git('init', '-q', '-b', 'main');
		git('config', 'user.name', 't');
		git('config', 'user.email', 't@example.invalid');
		writeFileSync(join(dir, 'a.txt'), 'base\n');
		commitAll('base');
		const base = git('rev-parse', 'HEAD');

		git('switch', '-q', '-c', 'side');
		writeFileSync(join(dir, 'b.txt'), 'side\n');
		commitAll('side');
		git('switch', '-q', 'main');
		writeFileSync(join(dir, 'c.txt'), 'main\n');
		commitAll('main');

		// "Evil merge": neither parent contains the key; the merge commit adds it.
		git('merge', '--no-ff', '--no-commit', 'side');
		const fakeKey = 'AI' + 'za' + 'C'.repeat(35); // assembled at runtime so this file holds no key shape
		writeFileSync(join(dir, 'a.txt'), `key = ${fakeKey}\n`);
		commitAll('merge');
		expect(git('rev-list', '--merges', `${base}..HEAD`).split('\n')).toHaveLength(1);

		const run = spawnSync('node', [script, '--range', `${base}..HEAD`], {
			cwd: dir,
			encoding: 'utf8'
		});
		expect(run.stderr).toContain('Google API key');
		expect(run.status).toBe(1);
	});
});
