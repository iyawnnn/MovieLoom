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
		noStory: string;
		signIn: string;
		done: string;
		general: (signedIn: boolean) => string;
		unmatched: (w: string) => string;
		few: (n: number, w: string) => string;
		watchedSignin: string;
	}
> = {
	en: {
		watchedSignin:
			'I can only leave out what you have watched when you are signed in, because that list is yours.',
		few: (n, w) =>
			n
				? `Only ${n} ${n === 1 ? 'film' : 'films'} in the catalog can be shown to avoid ${w}. Its labels do not describe plots, so a film with unclear labels is left out rather than guessed.`
				: `No film in the catalog can be shown to avoid ${w}. Its labels do not describe plots, so I would rather say so than guess.`,
		unmatched: (w) =>
			`I matched on genre, place and date only, so "${w}" is not reflected in these picks.`,
		hidden: (n) =>
			`${n} more close ${n === 1 ? 'match is' : 'matches are'} marked Mature and hidden. Choose "Show mature films" below to include them.`,
		imported: (t) => `I added "${t}" to the catalog just now from Wikidata.`,
		corrected: (from, to) => `I read "${from}" as "${to}".`,
		limited:
			'I could not look that title up elsewhere right now (daily lookup limit), so this is what the catalog already holds.',
		noStory: 'I have no sourced story order for this one, so these are in release order instead.',
		signIn:
			'I can not see what you have watched, so this starts from the beginning. Sign in to have it pick up where you left off.',
		done: 'You have watched every film of this one that the catalog holds, so here is the whole list.',
		general: (signedIn) =>
			signedIn
				? 'I do not know your taste yet (rate, favorite or mark at least 3 films as watched), so these are general picks, not personal ones.'
				: 'These are general picks, not personal ones. Sign in and add films to your library to get picks that fit your taste.'
	},
	tl: {
		watchedSignin:
			'Maiiwan ko lang ang mga napanood mo kapag naka-sign in ka, dahil sa iyo ang listahang iyon.',
		few: (n, w) =>
			n
				? `${n} lang na pelikula sa katalogo ang maipapakita nang walang ${w}. Hindi naglalarawan ng kuwento ang mga label nito, kaya hindi ko isinama ang mga hindi malinaw.`
				: `Walang pelikula sa katalogo na masisiguro kong walang ${w}. Hindi naglalarawan ng kuwento ang mga label nito, kaya mas mabuting sabihin ko ito kaysa manghula.`,
		unmatched: (w) =>
			`Genre, lugar at petsa lang ang natugma ko, kaya hindi nasasalamin sa mga ito ang "${w}".`,
		hidden: (n) =>
			`May ${n} pang malapit na tugma na may markang Mature at nakatago. Pindutin ang "Show mature films" sa ibaba para makita ito.`,
		imported: (t) => `Idinagdag ko ang "${t}" sa katalogo mula sa Wikidata.`,
		corrected: (from, to) => `Inakala kong ang "${from}" ay "${to}".`,
		limited:
			'Hindi ko ito mahanap sa ibang source ngayon (naabot na ang daily lookup limit), kaya ito ang laman na ng katalogo.',
		noStory:
			'Wala akong may-sources na story order para dito, kaya ayon sa petsa ng labas ang pagkakasunod-sunod.',
		signIn:
			'Hindi ko nakikita kung ano ang napanood mo, kaya mula sa simula ito. Mag-sign in para ituloy ko kung saan ka huminto.',
		done: 'Napanood mo na ang lahat ng pelikula nito na nasa katalogo, kaya narito ang buong listahan.',
		general: (signedIn) =>
			signedIn
				? 'Hindi ko pa alam ang panlasa mo (mag-rate, mag-favorite o mag-mark ng hindi bababa sa 3 pelikula bilang napanood), kaya pangkalahatang mungkahi ito, hindi personal.'
				: 'Pangkalahatang mungkahi ito, hindi personal. Mag-sign in at magdagdag ng mga pelikula sa library para sa mungkahing akma sa panlasa mo.'
	},
	taglish: {
		watchedSignin:
			'Maiiwan ko lang yung mga napanood mo kapag naka-sign in ka, kasi sa iyo yung list na yun.',
		few: (n, w) =>
			n
				? `${n} lang na movies sa catalog ang pwedeng ipakita na walang ${w}. Hindi naglalarawan ng plot ang labels nito, kaya inalis ko yung hindi malinaw.`
				: `Walang movie sa catalog na masisiguro kong walang ${w}. Hindi naglalarawan ng plot ang labels nito, kaya mas okay na sabihin ko kaysa manghula.`,
		unmatched: (w) =>
			`Genre, place at date lang ang na-match ko, kaya hindi reflected sa picks na ito ang "${w}".`,
		hidden: (n) =>
			`May ${n} pang close match na naka-mark na Mature at hidden. I-click mo ang "Show mature films" sa baba para makita.`,
		imported: (t) => `Nag-add ako ng "${t}" sa catalog mula sa Wikidata.`,
		corrected: (from, to) => `Inisip kong "${from}" ay "${to}".`,
		limited:
			'Hindi ko ma-lookup yan sa ibang source ngayon (daily lookup limit), kaya eto lang yung nasa catalog.',
		noStory:
			'Wala akong sourced na story order para dito, kaya release order muna ang pagkakasunod.',
		signIn:
			'Hindi ko nakikita kung ano na yung napanood mo, kaya sa simula tayo magsisimula. Mag-sign in para ituloy ko kung saan ka huminto.',
		done: 'Napanood mo na lahat ng movies nito na nasa catalog, kaya eto yung buong list.',
		general: (signedIn) =>
			signedIn
				? 'Hindi ko pa alam ang taste mo (mag-rate, mag-favorite o mag-mark ng at least 3 movies as watched), kaya general picks ito, hindi personal.'
				: 'General picks ito, hindi personal. Mag-sign in at mag-add ng movies sa library para sa picks na bagay sa taste mo.'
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
						: n.kind === 'franchise_no_story'
							? t.noStory
							: n.kind === 'franchise_signin'
								? t.signIn
								: n.kind === 'franchise_done'
									? t.done
									: n.kind === 'not_personal'
										? t.general(n.signedIn)
										: n.kind === 'unmatched'
											? t.unmatched(n.words.map(clip).join(', '))
											: n.kind === 'few_verified'
												? t.few(n.count, n.ruledOut.map(clip).join(', '))
												: n.kind === 'watched_signin'
													? t.watchedSignin
													: t.limited
		)
		.join(' ');
}
