// The `films` row of a title TMDB brought in: written on import (tmdb-discover.ts) and again on every refresh (tmdb-run.ts).
import { norm } from '../ingest/match';
import type { MediaKind } from '../../types';
import type { TmdbDetails } from './tmdb';

/** TMDB genre -> the Wikidata-style label the rest of the catalog filters on. */
const GENRE_LABEL: Record<string, string> = {
	Action: 'action film',
	Adventure: 'adventure film',
	Animation: 'animated film',
	Comedy: 'comedy film',
	Crime: 'crime film',
	Documentary: 'documentary film',
	Drama: 'drama film',
	Family: 'family film',
	Fantasy: 'fantasy film',
	History: 'historical film',
	Horror: 'horror film',
	Music: 'musical film',
	Mystery: 'mystery film',
	Romance: 'romance film',
	'Science Fiction': 'science fiction film',
	Thriller: 'thriller film',
	War: 'war film',
	Western: 'Western film',
	// Television only.
	Reality: 'reality',
	Soap: 'soap opera',
	Talk: 'talk show',
	News: 'news'
};

export function genreLabels(names: string[]): string[] {
	const out = names.map((n) => GENRE_LABEL[n]).filter((x): x is string => !!x);
	if (names.includes('Comedy') && names.includes('Romance')) out.push('romantic comedy film');
	return out;
}

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
const country = (code: string) => {
	try {
		return regions.of(code) ?? code;
	} catch {
		return code;
	}
};

/** The `films` row for a TMDB record. Pure. */
export function filmRow(id: string, d: TmdbDetails, kind: MediaKind = 'film') {
	const year = Number(d.release_date?.slice(0, 4));
	const titles = [d.title, d.original_title].filter((x): x is string => !!x?.trim());
	const original = d.original_title?.trim() || d.title!.trim();
	const imdb = d.external_ids?.imdb_id ?? d.imdb_id ?? null;
	return {
		id,
		kind,
		imdbId: imdb && /^tt\d{5,10}$/.test(imdb) ? imdb : null,
		...(kind === 'show' ? { tmdbTvId: d.id } : { tmdbId: d.id }),
		titleOriginal: original,
		titleEn: d.title?.trim() || null,
		altTitles: [...new Set(titles)].filter((t) => t !== original),
		searchText: norm(titles.join(' ')),
		year: Number.isFinite(year) ? year : null,
		releaseDate: d.release_date || null,
		runtime: d.runtime && d.runtime > 0 ? d.runtime : null,
		countries: (d.production_countries ?? []).map((c) => country(c.iso_3166_1)),
		languages: (d.spoken_languages ?? []).map((l) => l.english_name).filter(Boolean),
		genres: [
			...new Set([
				...genreLabels((d.genres ?? []).map((g) => g.name)),
				...(kind === 'show' &&
				d.original_language === 'ja' &&
				d.genres?.some((g) => g.name === 'Animation')
					? ['anime']
					: [])
			])
		],
		matchStatus: 'verified' as const,
		src: { created: { source: 'tmdb' }, tmdb: { source: 'tmdb' } }
	};
}
