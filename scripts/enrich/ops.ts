// Operator tool. No secrets are printed.
//   pnpm ops report            today's free-tier counters against the app's budgets
//   pnpm ops stop art|ai       emergency stop until 00:00 UTC, no redeploy (cached images keep being served)
//   pnpm ops resume art|ai     lift it
import { setStop, usageReport } from '../../src/lib/server/usage-report';
import { connect } from '../ingest/lib';

const [cmd, what] = process.argv.slice(2);
const db = connect();
const now = new Date();
if (cmd === 'report') {
	for (const l of await usageReport(db, now))
		console.log(
			`${l.name.padEnd(36)} ${String(l.used).padStart(8)} / ${String(l.limit).padEnd(6)} ${String(l.pct).padStart(6)}%  ${l.note ?? ''}`
		);
} else if ((cmd === 'stop' || cmd === 'resume') && (what === 'art' || what === 'ai')) {
	await setStop(db, what, cmd === 'stop', now);
	console.log(`${what}: ${cmd === 'stop' ? 'stopped until 00:00 UTC' : 'resumed'}`);
} else {
	console.error('usage: ops report | ops stop art|ai | ops resume art|ai');
	process.exitCode = 1;
}
