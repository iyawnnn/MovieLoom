/**
 * The unit a per-client limit counts. IPv4-mapped IPv6 is the IPv4 address; any other IPv6 address is its /64, because a
 * single household or host is routinely given a whole /64 and could otherwise rotate through 2^64 addresses.
 */
export function clientNet(ip: string): string {
	const bare = ip.split('%')[0].trim().toLowerCase();
	const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(bare);
	if (mapped) return mapped[1];
	if (!bare.includes(':')) return bare || 'unknown';
	if (bare.includes('.')) return bare; // other embedded-IPv4 forms are rare; keep them whole
	const [head, tail, ...extra] = bare.split('::');
	if (extra.length) return bare;
	const h = head ? head.split(':') : [];
	const t = tail ? tail.split(':') : [];
	const groups = bare.includes('::')
		? [...h, ...Array.from({ length: Math.max(8 - h.length - t.length, 0) }, () => '0'), ...t]
		: h;
	if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return bare;
	return `${groups
		.slice(0, 4)
		.map((g) => parseInt(g, 16).toString(16))
		.join(':')}::/64`;
}
