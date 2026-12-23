import { describe, expect, it } from 'vitest';
import {
	errorLabel,
	cspDirectives,
	robotsTxt,
	setSecurityHeaders,
	sitemapXml,
	safeRedirectPath
} from '../../src/lib/server/security';

describe('cspDirectives', () => {
	const d = cspDirectives('https://abc123.public.blob.vercel-storage.com/posters/');

	it('denies by default and only allows what the app uses', () => {
		expect(d['default-src']).toEqual(['self']);
		expect(d['object-src']).toEqual(['none']);
		expect(d['base-uri']).toEqual(['self']);
		expect(d['form-action']).toEqual(['self']);
		expect(d['frame-ancestors']).toEqual(['none']);
		expect(d['connect-src']).toEqual(['self']);
		expect(d['frame-src']).toEqual(['https://www.youtube-nocookie.com']);
	});

	it('lets scripts come from self only, with no unsafe-inline or eval', () => {
		expect(d['script-src']).toEqual(['self']);
		expect(JSON.stringify(d['script-src'])).not.toMatch(/unsafe/);
		// Inline style attributes cannot carry a nonce, so only the attribute directive is relaxed.
		expect(d['style-src']).toEqual(['self']);
		expect(d['style-src-attr']).toEqual(['unsafe-inline']);
	});

	it('allows images from self, data: and the Blob store origin only', () => {
		expect(d['img-src']).toEqual([
			'self',
			'data:',
			'https://abc123.public.blob.vercel-storage.com',
			'https://*.public.blob.vercel-storage.com'
		]);
	});

	it('ignores a missing or malformed Blob URL', () => {
		for (const bad of [
			undefined,
			'',
			'not a url',
			'javascript:alert(1)',
			'http://insecure.example'
		]) {
			expect(cspDirectives(bad)['img-src']).toEqual([
				'self',
				'data:',
				'https://*.public.blob.vercel-storage.com'
			]);
		}
	});
});

describe('setSecurityHeaders', () => {
	it('sets every header on an https response, including HSTS', () => {
		const h = new Headers();
		setSecurityHeaders(h, true);
		expect(h.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
		expect(h.get('x-content-type-options')).toBe('nosniff');
		expect(h.get('cross-origin-opener-policy')).toBe('same-origin');
		expect(h.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()');
		expect(h.get('strict-transport-security')).toMatch(/^max-age=\d+/);
	});

	it('omits HSTS over plain http', () => {
		const h = new Headers();
		setSecurityHeaders(h, false);
		expect(h.has('strict-transport-security')).toBe(false);
		expect(h.get('x-content-type-options')).toBe('nosniff');
	});
});

describe('robots.txt and sitemap.xml', () => {
	it('disallows everything and lists nothing while the site is private', () => {
		expect(robotsTxt(true, 'https://x.test')).toBe('User-agent: *\nDisallow: /\n');
		const xml = sitemapXml(true, 'https://x.test', ['/about']);
		expect(xml).not.toContain('<url>');
		expect(xml).toContain('<urlset');
	});

	it('allows crawling and lists paths once public', () => {
		const robots = robotsTxt(false, 'https://x.test');
		expect(robots).toContain('Allow: /');
		expect(robots).toContain('Sitemap: https://x.test/sitemap.xml');
		expect(sitemapXml(false, 'https://x.test', ['/about'])).toContain(
			'<loc>https://x.test/about</loc>'
		);
	});

	it('escapes XML in locations', () => {
		expect(sitemapXml(false, 'https://x.test', ['/a&b'])).toContain('/a&amp;b');
	});
});

describe('safeRedirectPath', () => {
	it('keeps same-site relative paths', () => {
		expect(safeRedirectPath('/library?x=1')).toBe('/library?x=1');
	});
	it.each([
		'//evil.test',
		'/\\evil.test',
		'https://evil.test',
		'javascript:alert(1)',
		'library',
		'/\t/evil.test',
		null,
		undefined,
		''
	])('rejects %s', (v) => {
		expect(safeRedirectPath(v)).toBe('/');
	});
});

describe('errorLabel', () => {
	it('keeps the error type and driver code but never the message, query or params', () => {
		const e = Object.assign(
			new Error('Failed query: select * from films where x = $1 params: secret-search-text'),
			{
				name: 'DrizzleQueryError',
				cause: { code: '57014' }
			}
		);
		const label = errorLabel(e);
		expect(label).toBe('DrizzleQueryError 57014');
		expect(label).not.toContain('secret-search-text');
		expect(errorLabel('plain string')).toBe('unknown');
		expect(errorLabel(new TypeError('boom with user text'))).toBe('TypeError');
	});
});
