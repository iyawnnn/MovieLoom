import type { PageServerLoad } from './$types';
import { tmdbEnabled } from '#lib/server/providers.ts';

export const load: PageServerLoad = () => ({ tmdb: tmdbEnabled() });
