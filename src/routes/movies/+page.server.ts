import type { PageServerLoad } from './$types';
import { loadHome } from '#lib/server/home-page.ts';

export const load: PageServerLoad = (event) => loadHome('film', event);
