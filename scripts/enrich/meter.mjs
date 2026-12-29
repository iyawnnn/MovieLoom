// Preloaded into each job of a catalog batch (batch.ts): counts requests and bytes per host, the database included, and
// writes the totals to BATCH_METER when the job ends. Host names only: a URL can carry a key.
import { writeFileSync } from 'node:fs';

/** @type {Record<string, { requests: number, failed: number, sent: number, received: number }>} */
const hosts = {};
const real = globalThis.fetch;

/** @type {typeof fetch} */
globalThis.fetch = async (input, init) => {
	const host = new URL(input instanceof Request ? input.url : input).hostname;
	const h = (hosts[host] ??= { requests: 0, failed: 0, sent: 0, received: 0 });
	h.requests++;
	if (typeof init?.body === 'string') h.sent += Buffer.byteLength(init.body);
	try {
		const res = await real(input, init);
		if (!res.ok) h.failed++;
		// Decoded body size, which is larger than what a compressed response used on the wire.
		res
			.clone()
			.arrayBuffer()
			.then((b) => (h.received += b.byteLength))
			.catch(() => {});
		return res;
	} catch (e) {
		h.failed++;
		throw e;
	}
};

process.on('exit', () => {
	if (process.env.BATCH_METER) writeFileSync(process.env.BATCH_METER, JSON.stringify(hosts));
});
