// Security headers, CSP and crawler files. Pure functions so they are unit-testable; hooks and routes call them.
import type { Config } from '@sveltejs/kit/vite';

type Csp = NonNullable<NonNullable<Config['csp']>['directives']>;

const BLOB_WILDCARD = 'https://*.public.blob.vercel-storage.com';

/** Origin of an https URL, or null. A bad BLOB_PUBLIC_URL must not widen the policy. */
function httpsOrigin(value: string | undefined): `https://${string}.${string}` | null {
	try {
		const u = new URL(value ?? '');
		return u.protocol === 'https:' ? (u.origin as `https://${string}.${string}`) : null;
	} catch {
		return null;
	}
}

/** Directives for kit.csp. SvelteKit adds nonces (hashes when prerendering) to script-src and style-src. */
export function cspDirectives(blobPublicUrl?: string): Csp {
	const blob = httpsOrigin(blobPublicUrl);
	return {
		'default-src': ['self'],
		'script-src': ['self'],
		'style-src': ['self'],
		// Style attributes (Svelte style: directives, app.html) cannot carry a nonce; scripts stay strict.
		'style-src-attr': ['unsafe-inline'],
		'img-src': ['self', 'data:', ...(blob ? [blob] : []), BLOB_WILDCARD],
		'font-src': ['self'],
		'connect-src': ['self'],
		'frame-src': ['https://www.youtube-nocookie.com'],
		'object-src': ['none'],
		'base-uri': ['self'],
		'form-action': ['self'],
		'frame-ancestors': ['none']
	};
}

export function setSecurityHeaders(headers: Headers, https: boolean): void {
	headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	headers.set('X-Content-Type-Options', 'nosniff');
	headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
	headers.set('Cross-Origin-Opener-Policy', 'same-origin');
	if (https) headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}

/** While `noindex` is true (private beta) crawlers are told to stay away and the sitemap is empty. */
export function robotsTxt(noindex: boolean, origin: string): string {
	return noindex
		? 'User-agent: *\nDisallow: /\n'
		: `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /account\n\nSitemap: ${origin}/sitemap.xml\n`;
}

const xml = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function sitemapXml(noindex: boolean, origin: string, paths: string[]): string {
	const urls = noindex ? [] : paths;
	return (
		'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
		urls.map((p) => `<url><loc>${xml(origin + p)}</loc></url>\n`).join('') +
		'</urlset>\n'
	);
}

/** A same-site path for post-login redirects. Anything else (absolute, protocol-relative, backslash tricks) becomes "/". */
export function safeRedirectPath(value: string | null | undefined): string {
	if (!value || !value.startsWith('/') || /^\/[/\\]/.test(value)) return '/';
	// Control characters (tab, newline) and backslashes are stripped or rewritten by browsers: "/\t/evil.test" becomes "//evil.test".
	if ([...value].some((c) => c.charCodeAt(0) < 32 || c === '\\')) return '/';
	return value;
}

/**
 * A log-safe description of an error: its type and the driver's SQLSTATE or code, never its message.
 * Drizzle/Postgres messages embed the SQL and its parameters, which would put visitors' search text
 * and chat messages into the logs.
 */
export function errorLabel(e: unknown): string {
	if (!(e instanceof Error)) return 'unknown';
	const code = (e as { cause?: { code?: unknown } }).cause?.code ?? (e as { code?: unknown }).code;
	return typeof code === 'string' || typeof code === 'number' ? `${e.name} ${code}` : e.name;
}
