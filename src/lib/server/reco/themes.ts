// The words of a request that describe a story, turned into what the catalog's keywords and overviews say. The catalog is in
// English, so everyday Filipino theme words are read as their English ones here; a word this list does not know is matched by its
// own beginning. Vocabulary only: no film data lives here.
import { contentWords } from './parse';

/** What to look for (a regex alternation over word beginnings), and what a viewer calls it: the first is the plain English for all of them. */
const THEMES: [string, string][] = [
	['father son|parent child|father figure', 'father and son,father son'],
	['father daughter|parent child', 'father and daughter,father daughter'],
	['father son|father daughter|parent child', 'father and child,mag ama'],
	['mother daughter|parent child', 'mother and daughter,mother daughter'],
	['mother son|parent child', 'mother and son,mother son'],
	['mother son|mother daughter|parent child', 'mother and child,mag ina'],
	['found famil|surrogate famil|makeshift famil', 'found family,chosen family'],
	['father|dad', 'father,fathers,dad,dads,tatay,ama,papa'],
	['mother|mom', 'mother,mothers,mom,moms,nanay,ina,mama'],
	['son\\M|sons\\M', 'son,sons'],
	['daughter', 'daughter,daughters'],
	[
		'sibling|brother|sister',
		'siblings,sibling,brother,brothers,sister,sisters,magkapatid,kapatid,kapatiran'
	],
	['friend', 'friendship,friend,friends,kaibigan,magkaibigan,barkada,pagkakaibigan'],
	[
		'co-?worker|workplace|office|colleague',
		'coworker,coworkers,co workers,colleague,colleagues,workplace,office,opisina,katrabaho'
	],
	[
		'grief|griev|mourn|bereave|widow|loss of loved|death of (?:a )?(?:child|father|mother|husband|wife)',
		'grief,grieving,mourning,loss,pagluluksa,namatayan,nawalan'
	],
	['hope', 'hope,hopeful,pag asa'],
	[
		'reconcil|reuni|estranged',
		'reconciliation,reconcile,reunite,reunion,estranged,nagkabati,magkabati,nagkasundo,nagkita ulit'
	],
	[
		'betray|treason|treacher',
		'betrayal,betray,betrayed,backstabbing,pagtataksil,traydor,pagtatraydor'
	],
	[
		'politic|president|government|senator',
		'politics,political,politiko,politika,pulitika,gobyerno'
	],
	['corrupt', 'corruption,corrupt,korapsyon,katiwalian'],
	['revenge|vengeance|vigilante', 'revenge,vengeance,paghihiganti,ganti'],
	['affair|infidel|adulter|mistress', 'infidelity,affair,cheating,kabit,pangangaliwa,nangangaliwa'],
	['marriage|married|divorce|husband wife', 'marriage,married,divorce,mag asawa,asawa,kasal'],
	['love|romance', 'love story,love stories,pagmamahal,pagmamahalan,pag ibig'],
	['first love|teenage love|high school', 'first love,unang pag ibig'],
	[
		'school|teacher|student',
		'school,teacher,student,students,guro,eskwela,eskwelahan,paaralan,estudyante'
	],
	['poverty|poor|slum|working class', 'poverty,poor,mahirap,kahirapan'],
	['wealth|rich|upper class|class differ', 'rich,wealthy,mayaman,wealth'],
	['immigrant|migrant|overseas|diaspora', 'immigrant,immigrants,immigration,ofw,overseas'],
	['faith|religio|church|priest', 'faith,religion,religious,pananampalataya,simbahan'],
	['illness|cancer|disease|terminal', 'illness,sick,cancer,sakit,may sakit'],
	['dream|ambition|aspir', 'dreams,ambition,pangarap'],
	['lonel|isolat|solitude', 'lonely,loneliness,alone,isolation,mag isa,pag iisa,nag iisa'],
	['surviv', 'survival,survive,survivors'],
	['small town|village|rural', 'small town,village,probinsya,baryo'],
	['secret', 'secret,secrets,lihim,sikreto'],
	['prison|inmate|jail', 'prison,jail,kulungan,bilangguan'],
	['lawyer|court|trial|judge', 'courtroom,lawyer,lawyers,legal,trial,abogado,korte'],
	['journalis|reporter|newspaper', 'journalist,journalists,journalism,reporter,mamamahayag'],
	['heist|robber|thie', 'heist,heists,robbery,thieves,nakawan,magnanakaw'],
	['cook|chef|restaurant|food', 'food,cooking,chef,restaurant,pagkain,pagluluto'],
	['music|band|singer', 'music,musician,musicians,band,musika,banda'],
	['sport|athlet|box|basketball|football|baseball', 'sports,sport,athlete,palakasan'],
	['road trip|journey|travel', 'road trip,journey,paglalakbay,biyahe'],
	['unreliable narrator|gaslight|deception|psycholog', 'unreliable narrator'],
	[
		'melanchol|wistful|lonel|gloom|bleak|tragic',
		'melancholy,melancholic,bleak,gloomy,wistful,somber'
	],
	[
		'contemplat|introspect|slow burn|lyrical|melanchol',
		'quiet and contemplative,quiet,slow burn,slow,atmospheric,meditative,contemplative,tahimik'
	],
	[
		'heartwarm|feel-?good|uplifting|comfort|wholesome|gentle|friendship',
		'heartwarming and gentle,heartwarming,warm,cozy,gentle,comforting,uplifting,magaan'
	],
	['clever|witty|mastermind|con artist|con man', 'clever,smart,witty,matalino'],
	['growing up|coming of age|adolesc', 'growing up,youth,kabataan,pagbibinata,pagdadalaga']
];
const norm = (s: string) =>
	s
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
const TRIGGERS = THEMES.flatMap(([re, words]) => {
	const all = words.split(',');
	return all.map((w) => ({ re, w, plain: all[0] }));
}).sort((a, b) => b.w.length - a.w.length);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const isThemeWord = (w: string) => TRIGGERS.some((t) => t.w === norm(w));

/** The themes a request names, and the content words left over. */
function read(text: string) {
	let left = ` ${norm(text)} `;
	const themes: { re: string; plain: string }[] = [];
	for (const { re, w, plain } of TRIGGERS)
		if (left.includes(` ${w} `)) {
			left = left.replaceAll(` ${w} `, '  ');
			if (!themes.some((t) => t.plain === plain)) themes.push({ re, plain });
		}
	return { themes, words: contentWords(left).filter((w) => w.length >= 4) };
}

/** At most five patterns, each a Postgres and JavaScript alternation to be tried at the start of a word. */
export function themeTerms(text: string): string[] {
	const { themes, words } = read(text);
	return [
		...themes.map((t) => t.re),
		// "Reconciles", "reconciled": the first letters carry the meaning; a short word is matched whole.
		...words.map((w) => escapeRe(w.length > 7 ? w.slice(0, 7) : w.replace(/(?:ies|es|s)$/, '')))
	].slice(0, 5);
}

/** The request in plain English for the embedding: titles are matched on what is described, not on "a", "rainy" or "gusto ko". */
export function plainTheme(text: string, genres: string[] = []): string {
	const { themes, words } = read(text);
	return `A ${genres.join(' ')} story about ${[...themes.map((t) => t.plain), ...words].join(', ')}`.replace(
		/\s+/g,
		' '
	);
}
