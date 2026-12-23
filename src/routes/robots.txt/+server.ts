import type { RequestHandler } from './$types';
import { ROBOTS } from '#lib/seo.ts';
import { robotsTxt } from '#lib/server/security.ts';

export const GET: RequestHandler = ({ url }) =>
	new Response(robotsTxt(ROBOTS === 'noindex', url.origin), {
		headers: {
			'content-type': 'text/plain; charset=utf-8',
			'cache-control': 'public, max-age=3600'
		}
	});
