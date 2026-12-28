// The honest footnotes of an answer: what was held back, corrected or added. Pure text.
import type { Note } from './retrieve';

const TEXT = {
	watchedSignin:
		'I can only leave out what you have watched when you are signed in, because that list is yours.',
	few: (n: number, w: string) =>
		n
			? `Only ${n} ${n === 1 ? 'title' : 'titles'} in the catalog can be shown without ${w}. Its data does not describe every plot, so one that cannot be checked is left out rather than guessed.`
			: `Nothing in the catalog can be shown without ${w}. Its data does not describe every plot, so I would rather say so than guess.`,
	nearest: 'Nothing in the catalog is quite that, so these are the nearest I have.',
	// "Less violent" is only ever said about what the data proves: an age rating and the absence of violence tags.
	milderUnverified:
		'I could not confirm "less violent" for enough titles (it needs a US age rating and no violence tags), so these are the closest matches, not verified milder ones.',
	lengthUnknown:
		'I have no reliable length to compare with there, so these are not chosen by how long they are.',
	sharedName: (n: string, main: boolean) =>
		main
			? `More than one character is called ${n}, so the best-known one comes first.`
			: `Several different characters are called ${n}. Add a surname, an actor or a franchise to narrow it down.`,
	unknownName: (n: string) =>
		`No cast list or credit in the catalog has "${n}", so I left that out.`,
	imported: (t: string) => `I added "${t}" to the catalog just now from Wikidata.`,
	corrected: (from: string, to: string) => `I read "${from}" as "${to}".`,
	limited:
		'I could not look that title up elsewhere right now (daily lookup limit), so this is what the catalog already holds.',
	noStory: 'I have no sourced story order for this one, so these are in release order instead.',
	signIn:
		'I can not see what you have watched, so this starts from the beginning. Sign in to have it pick up where you left off.',
	done: 'You have watched everything of this one that the catalog holds, so here is the whole list.',
	general: (signedIn: boolean) =>
		signedIn
			? 'I do not know your taste yet (favorite, save or mark at least 3 titles as watched), so these are general picks, not personal ones.'
			: 'These are general picks, not personal ones. Sign in and add titles to your library to get picks that fit your taste.'
};

/** Footnotes to append to a reply. Titles come from the catalog or the viewer's own words, clipped. */
export function renderNotes(notes: Note[]): string {
	const t = TEXT;
	const clip = (s: string) => s.slice(0, 80);
	return notes
		.map((n) =>
			n.kind === 'length'
				? n.text
				: n.kind === 'length_unknown'
					? t.lengthUnknown
					: n.kind === 'shared_name'
						? t.sharedName(clip(n.name), n.main)
						: n.kind === 'unknown_name'
							? t.unknownName(clip(n.name))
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
													: n.kind === 'nearest'
														? t.nearest
														: n.kind === 'few_verified'
															? t.few(n.count, n.ruledOut.map(clip).join(', '))
															: n.kind === 'watched_signin'
																? t.watchedSignin
																: n.kind === 'milder_unverified'
																	? t.milderUnverified
																	: t.limited
		)
		.join(' ');
}
