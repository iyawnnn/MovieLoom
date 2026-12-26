<script lang="ts">
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import FilmHero from '#lib/components/FilmHero.svelte';
	import ExternalRating from '#lib/components/ExternalRating.svelte';
	import FilmActions from '#lib/components/FilmActions.svelte';
	import TrailerEmbed from '#lib/components/TrailerEmbed.svelte';
	import CreditList from '#lib/components/CreditList.svelte';
	import SeriesOrder from '#lib/components/SeriesOrder.svelte';
	import SourcesList from '#lib/components/SourcesList.svelte';
	import Shelf from '#lib/components/Shelf.svelte';
	import { genreLabel } from '#lib/genres.ts';
	import { clip } from '#lib/seo.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const f = $derived(data.film);
	const facts = $derived(
		[
			f.year ? String(f.year) : null,
			f.runtime ? `${f.runtime} min` : null,
			f.genres.map(genreLabel).join(', ') || null,
			f.countries.join(', ') || null
		].filter((x): x is string => !!x)
	);
	const description = $derived(
		f.synopsis
			? clip(f.synopsis, 155)
			: `${f.title}${f.year ? ` (${f.year})` : ''}: facts, credits and sources on MovieLoom.`
	);
	const ld = $derived({
		'@context': 'https://schema.org',
		'@type': 'Movie',
		name: f.title,
		...(f.titleEn && f.titleEn !== f.title ? { alternateName: f.titleEn } : {}),
		...(f.year ? { datePublished: String(f.year) } : {}),
		...(f.posterUrl ? { image: f.posterUrl } : {}),
		...(f.synopsis ? { description: f.synopsis } : {}),
		...(f.genres.length ? { genre: f.genres } : {}),
		...(f.credits.directors.length
			? { director: f.credits.directors.map((p) => ({ '@type': 'Person', name: p.name })) }
			: {})
	});
	const members = $derived(
		(f.series?.members ?? []).map((m) => ({
			film: { id: m.id, title: m.title, year: m.year },
			ordinal: m.ordinal
		}))
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

<SeoHead
	title="{f.title}{f.year ? ` (${f.year})` : ''}"
	{description}
	url={page.url.origin + '/film/' + f.id}
	image={f.posterUrl ?? f.backdropUrl}
	{ld}
/>

<FilmHero film={f} priority showPoster>
	{#if facts.length}
		<ul class="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-ink-soft">
			{#each facts as fact (fact)}<li>{fact}</li>{/each}
		</ul>
	{/if}
	<ExternalRating rating={f.rating} certification={f.certification} />
	<div class="pt-2">
		<FilmActions filmId={f.id} signedIn={data.signedIn} initial={data.state} />
	</div>
</FilmHero>

<div class="page-x grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
	<div class="grid content-start gap-8">
		{#if f.tmdb?.overview}
			<section aria-labelledby="synopsis-h">
				<h2 id="synopsis-h" class="text-xl font-extrabold">About</h2>
				{#if f.tmdb.tagline}
					<p class="mt-1 text-sm font-semibold text-ink-muted italic">{f.tmdb.tagline}</p>
				{/if}
				<p class="mt-2 max-w-prose text-base leading-relaxed text-ink-soft">{f.tmdb.overview}</p>
				<p class="text-xs text-ink-muted">
					From
					<a
						href="https://www.themoviedb.org"
						rel="noopener noreferrer"
						class="inline-flex min-h-11 items-center underline hover:text-ink"
					>
						TMDB
					</a>.
				</p>
				{#if f.tmdb.keywords.length}
					<ul class="mt-2 flex flex-wrap gap-2" aria-label="Keywords">
						{#each f.tmdb.keywords.slice(0, 12) as k (k)}
							<li class="rounded-full bg-surface px-3 py-1 text-xs text-ink-soft">{k}</li>
						{/each}
					</ul>
				{/if}
			</section>
		{:else if f.lead}
			<section aria-labelledby="synopsis-h">
				<h2 id="synopsis-h" class="text-xl font-extrabold">About</h2>
				<p class="mt-2 max-w-prose text-base leading-relaxed text-ink-soft">{f.lead.text}</p>
				<p class="text-xs text-ink-muted">
					From
					<a
						href={f.lead.url}
						rel="noopener noreferrer"
						class="inline-flex min-h-11 items-center underline hover:text-ink"
					>
						Wikipedia
					</a>
					({f.lead.license ?? 'CC BY-SA 4.0'}).
				</p>
			</section>
		{/if}

		{#if f.trailer}
			<section aria-labelledby="trailer-h">
				<h2 id="trailer-h" class="mb-2 text-xl font-extrabold">Trailer</h2>
				<TrailerEmbed
					videoId={f.trailer.videoId}
					title={f.title}
					official={f.trailer.status === 'official'}
				/>
			</section>
		{/if}

		{#if f.series}
			<section aria-labelledby="series-h">
				<h2 id="series-h" class="text-xl font-extrabold">
					Part of <a
						href="/series/{encodeURIComponent(f.series.id)}"
						class="text-accent-strong underline"
					>
						{f.series.name}
					</a>
				</h2>
				<div class="mt-4">
					<SeriesOrder {members} currentId={f.id} />
				</div>
			</section>
		{/if}
	</div>

	<aside aria-label="Credits" class="grid content-start gap-6">
		<dl class="grid gap-5">
			<CreditList label="Directed by" people={f.credits.directors} />
			<CreditList label="Cast" people={f.credits.cast} />
			{#if f.languages.length}
				<div>
					<dt class="text-xs font-semibold text-ink-muted">Language</dt>
					<dd class="mt-1">{f.languages.join(', ')}</dd>
				</div>
			{/if}
		</dl>
	</aside>
</div>

{#if f.related.length}
	<Shelf
		shelf={{
			id: 'related',
			title: 'Related films',
			reason: 'Films linked to this one in Wikidata.',
			films: f.related
		}}
	/>
{/if}

<SourcesList sources={f.sources} canon={f.canon} />
