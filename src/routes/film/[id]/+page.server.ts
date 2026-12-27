import { loadTitle } from '#lib/server/title-page.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => loadTitle('film', event.params.id, event);
