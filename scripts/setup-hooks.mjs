// Points git at the in-repo hooks. Runs from `prepare`; harmless where there is no git checkout (CI tarballs, Vercel).
import { execFileSync } from 'node:child_process';
try {
	execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' });
} catch {
	// not a git checkout: nothing to hook
}
