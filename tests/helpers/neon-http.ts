// A local stand-in for Neon's SQL-over-HTTP endpoint, backed by an in-memory Postgres. It lets a test run a real job, in its own
// process with its own database client, without Neon.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PGlite } from '@electric-sql/pglite';

/** Values cross the wire as text in both directions, whatever their type: the driver converts them. */
const asIs = new Proxy({}, { get: () => (v: unknown) => v });

export async function neonHttp(client: PGlite) {
	const server = createServer((req, res) => {
		let body = '';
		req.on('data', (c: Buffer) => (body += c.toString()));
		req.on('end', () => {
			const { query, params } = JSON.parse(body) as { query: string; params: unknown[] };
			client
				.query(query, params, { rowMode: 'array', parsers: asIs, serializers: asIs })
				.then((r) => {
					res.end(
						JSON.stringify({
							fields: r.fields,
							rows: r.rows,
							rowCount: r.rows.length || (r.affectedRows ?? 0),
							command: 'QUERY',
							rowAsArray: true
						})
					);
				})
				.catch((e: Error) => {
					res.statusCode = 400;
					res.end(JSON.stringify({ message: e.message }));
				});
		});
	});
	await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
	return {
		env: {
			DATABASE_URL: 'postgres://user:password@localhost/db',
			NEON_LOCAL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/sql`,
			NODE_OPTIONS: `--import ${pathToFileURL(resolve('tests/helpers/neon-local.mjs')).href}`
		},
		close: () => new Promise((ok) => server.close(ok))
	};
}
