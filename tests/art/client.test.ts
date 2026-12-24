import { describe, expect, it } from 'vitest';
import { clientNet } from '../../src/lib/server/art/client';

describe('clientNet', () => {
	it('keeps an IPv4 address and unwraps an IPv4-mapped IPv6 one', () => {
		expect(clientNet('203.0.113.9')).toBe('203.0.113.9');
		expect(clientNet('::ffff:203.0.113.9')).toBe('203.0.113.9');
		expect(clientNet('::FFFF:203.0.113.9')).toBe('203.0.113.9');
	});
	it('reduces every address in one /64 to the same key, however it is spelled', () => {
		const a = clientNet('2001:db8:1:2:aaaa:bbbb:cccc:dddd');
		expect(a).toBe('2001:db8:1:2::/64');
		expect(clientNet('2001:0db8:0001:0002:0:0:0:1')).toBe(a);
		expect(clientNet('2001:db8:1:2::1')).toBe(a);
		expect(clientNet('2001:DB8:1:2:ffff:ffff:ffff:ffff%eth0')).toBe(a);
		expect(clientNet('2001:db8:1:3::1')).not.toBe(a);
	});
	it('expands :: at the start and the end', () => {
		expect(clientNet('::1')).toBe('0:0:0:0::/64');
		expect(clientNet('2001:db8::')).toBe('2001:db8:0:0::/64');
	});
	it('never throws on odd input', () => {
		for (const x of ['', 'unknown', '1:2:3', 'gggg::1', '1::2::3', 'a:b:c:d:e:f:g:h:i'])
			expect(typeof clientNet(x)).toBe('string');
		expect(clientNet('')).toBe('unknown');
	});
});
