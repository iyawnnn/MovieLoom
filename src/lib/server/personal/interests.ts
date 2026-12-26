// What a request says about taste, as theme names only. The text a viewer typed never reaches storage: just `genre:horror`,
// `concept:mind_bending`, `origin:ph`.
import type { Filter } from '../reco/parse';

export function interestFacets(intent: Partial<Filter> | undefined | null): string[] {
	if (!intent) return [];
	const out: string[] = [];
	for (const g of intent.genres ?? []) out.push(`genre:${g.toLowerCase()}`);
	for (const c of intent.concepts ?? []) out.push(`concept:${c}`);
	if (intent.origin === 'PH') out.push('origin:ph');
	return out.slice(0, 6);
}
