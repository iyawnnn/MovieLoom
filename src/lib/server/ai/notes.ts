// The honest footnotes of an answer: what was held back, corrected or added, in the viewer's language. Pure text.
import type { Lang } from './companion';
import type { Note } from './retrieve';

const TEXT: Record<
	Lang,
	{
		hidden: (n: number) => string;
		imported: (t: string) => string;
		corrected: (from: string, to: string) => string;
		limited: string;
	}
> = {
	en: {
		hidden: (n) =>
			`${n} more close ${n === 1 ? 'match is' : 'matches are'} marked Mature and hidden. Choose "Show mature films" below to include them.`,
		imported: (t) => `I added "${t}" to the catalog just now from Wikidata.`,
		corrected: (from, to) => `I read "${from}" as "${to}".`,
		limited:
			'I could not look that title up elsewhere right now (daily lookup limit), so this is what the catalog already holds.'
	},
	tl: {
		hidden: (n) =>
			`May ${n} pang malapit na tugma na may markang Mature at nakatago. Pindutin ang "Show mature films" sa ibaba para makita ito.`,
		imported: (t) => `Idinagdag ko ang "${t}" sa katalogo mula sa Wikidata.`,
		corrected: (from, to) => `Inakala kong ang "${from}" ay "${to}".`,
		limited:
			'Hindi ko ito mahanap sa ibang source ngayon (naabot na ang daily lookup limit), kaya ito ang laman na ng katalogo.'
	},
	taglish: {
		hidden: (n) =>
			`May ${n} pang close match na naka-mark na Mature at hidden. I-click mo ang "Show mature films" sa baba para makita.`,
		imported: (t) => `Nag-add ako ng "${t}" sa catalog mula sa Wikidata.`,
		corrected: (from, to) => `Inisip kong "${from}" ay "${to}".`,
		limited:
			'Hindi ko ma-lookup yan sa ibang source ngayon (daily lookup limit), kaya eto lang yung nasa catalog.'
	}
};

/** Footnotes to append to a reply. Titles come from the catalog or the viewer's own words, clipped. */
export function renderNotes(lang: Lang, notes: Note[]): string {
	const t = TEXT[lang];
	const clip = (s: string) => s.slice(0, 80);
	return notes
		.map((n) =>
			n.kind === 'hidden_mature'
				? t.hidden(n.count)
				: n.kind === 'imported'
					? t.imported(clip(n.title))
					: n.kind === 'corrected'
						? t.corrected(clip(n.from), clip(n.to))
						: t.limited
		)
		.join(' ');
}
