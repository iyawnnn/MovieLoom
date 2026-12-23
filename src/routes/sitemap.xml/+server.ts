import type { RequestHandler } from './$types';
import { ROBOTS } from '#lib/seo.ts';
import { sitemapXml } from '#lib/server/security.ts';

// Static pages only. Film pages join the list at launch (needs the catalog query; owned by the catalog pages).
const PATHS = ['/', '/about', '/legal', '/privacy', '/terms'];

export const GET: RequestHandler = ({ url }) =>
	new Response(sitemapXml(ROBOTS === 'noindex', url.origin, PATHS), {
		headers: {
			'content-type': 'application/xml; charset=utf-8',
			'cache-control': 'public, max-age=3600'
		}
	});
