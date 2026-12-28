import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/** Discover's address before it covered shows: old links and bookmarks keep their filters. */
export const GET: RequestHandler = ({ url }) => redirect(308, `/discover${url.search}`);
