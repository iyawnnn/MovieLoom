// Gives a GitHub environment its own way into one database: applies job-role.sql, sets a new random password for that role, and
// stores the resulting address as the environment's DATABASE_URL secret. Nothing is printed or written to disk, and running it
// again replaces the password. Needs the owner's DATABASE_URL and a signed-in `gh`.
//   node --env-file=.env --import tsx scripts/enrich/job-role.ts --host <host> --environment catalog-dev
// --host must be the host of DATABASE_URL: it makes the person say which database this is.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { arg, need } from '../ingest/lib';

const url = new URL(need('DATABASE_URL'));
const environment = arg('environment') ?? '';
if (!/^catalog-(dev|production)$/.test(environment)) throw new Error('name the --environment');
if (arg('host') !== url.hostname) throw new Error(`DATABASE_URL points at ${url.hostname}`);

const owner = neon(url.href);
// One statement a request: that is all Neon's HTTP endpoint takes. A blank line ends each one in the file.
for (const statement of readFileSync('scripts/enrich/job-role.sql', 'utf8').split(/;\r?\n\r?\n/))
	await owner.query(statement);
const password = randomBytes(32).toString('hex');
await owner.query(`alter role catalog_jobs with login password '${password}'`);

url.username = 'catalog_jobs';
url.password = password;
const jobs = neon(url.href);
const [{ films }] = await jobs.query('select count(*)::int as films from films');
const refused = await jobs.query('select 1 from session limit 1').then(
	() => false,
	(e: Error) => e.message.includes('permission denied')
);
if (!refused) throw new Error('the role can read sessions: nothing was stored');

const gh = spawnSync('gh', ['secret', 'set', 'DATABASE_URL', '--env', environment], {
	input: url.href,
	stdio: ['pipe', 'ignore', 'inherit']
});
if (gh.status !== 0) throw new Error('gh could not store the secret');
console.log(
	`${environment}: DATABASE_URL set for catalog_jobs, ${films} films readable, sessions refused`
);
