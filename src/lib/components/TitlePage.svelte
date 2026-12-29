<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import Button from '#lib/components/Button.svelte';
	import CastRail from '#lib/components/CastRail.svelte';
	import ExternalRating from '#lib/components/ExternalRating.svelte';
	import FilmActions from '#lib/components/FilmActions.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import FilmHero from '#lib/components/FilmHero.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Poster from '#lib/components/Poster.svelte';
	import Rail from '#lib/components/Rail.svelte';
	import Shelf from '#lib/components/Shelf.svelte';
	import SourcesList from '#lib/components/SourcesList.svelte';
	import WatchedMark from '#lib/components/WatchedMark.svelte';
	import TrailerEmbed from '#lib/components/TrailerEmbed.svelte';
	import { watchedHere } from '#lib/watched.ts';
	import { genreLabel } from '#lib/genres.ts';
	import { clip } from '#lib/seo.ts';
	import Icon from '#lib/ui/Icon.svelte';
	import SeasonList from './SeasonList.svelte';
	import { personHref, titleHref } from '#lib/media.ts';
	import type { loadTitle } from '#lib/server/title-page.ts';

	let { data }: { data: Awaited<ReturnType<typeof loadTitle>> } = $props();
	const f = $derived(data.film);

	const runtime = $derived.by(() => {
		if (!f.runtime) return null;
		const h = Math.floor(f.runtime / 60);
		const m = f.runtime % 60;
		return [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ');
	});
	// One short text, credited to where it is from.
	const about = $derived(
		f.tmdb?.overview
			? { text: f.tmdb.overview, from: 'TMDB', url: 'https://www.themoviedb.org', license: null }
			: f.lead
				? {
						text: f.lead.text,
						from: 'Wikipedia',
						url: f.lead.url,
						license: f.lead.license ?? 'CC BY-SA 4.0'
					}
				: null
	);
	const show = $derived(f.show);
	const count = (n: number, one: string) => `${n} ${n === 1 ? one : one + 's'}`;
	const day = (iso: string) =>
		new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
	const directors = $derived(
		f.credits.directors.length ? f.credits.directors.map((p) => p.name) : (f.tmdb?.directors ?? [])
	);
	/** Who made it: a film's directors, a show's creators. */
	const makers = $derived(show ? show.creators : directors);
	const cast = $derived(
		f.tmdb?.billed.length
			? f.tmdb.billed
			: f.credits.cast.slice(0, 20).map((p) => ({ name: p.name, character: null, photoUrl: null }))
	);
	function languageName(code: string | null | undefined) {
		if (!code) return null;
		try {
			return new Intl.DisplayNames('en', { type: 'language' }).of(code) ?? null;
		} catch {
			return null;
		}
	}
	const facts = $derived(
		[
			['Original title', f.titleOriginal],
			[show ? 'First aired' : 'Released', f.tmdb?.releaseDate ? day(f.tmdb.releaseDate) : null],
			[
				show?.ended ? 'Last aired' : 'Latest episode',
				show?.lastAirDate && show.lastAirDate !== f.tmdb?.releaseDate ? day(show.lastAirDate) : null
			],
			['Status', show && show.ended !== null ? (show.ended ? 'Ended' : 'Still running') : null],
			['Network', show?.networks.slice(0, 2).join(', ') || null],
			['Original language', languageName(f.tmdb?.originalLanguage) ?? f.languages[0] ?? null],
			['Country', f.countries.slice(0, 3).join(', ') || null],
			['Production', f.tmdb?.companies.slice(0, 3).join(', ') || null]
		].filter((x): x is [string, string] => !!x[1])
	);

	const collection = $derived(data.collection);
	const others = $derived(collection?.films.filter((x) => x.id !== f.id) ?? []);
	const before = $derived(new Set(collection?.watched ?? []));
	/** With what this tab has marked since the page loaded. */
	const seen = (id: string) => watchedHere.get(id) ?? before.has(id);
	const watched = $derived(collection?.films.filter((x) => seen(x.id)).length ?? 0);
	// The collection has its own row: do not repeat it below unless that would leave the row nearly empty.
	const similar = $derived.by(() => {
		const inside = new Set(others.map((x) => x.id));
		const rest = f.related.filter((x) => !inside.has(x.id));
		return rest.length >= 4 ? rest : f.related;
	});

	let playing = $state<string | null>(null);
	let dlg = $state<HTMLDialogElement>();
	function play(videoId: string) {
		playing = videoId;
		dlg?.showModal();
	}
	// "Watch trailer" on another page links here with #trailer. Coming back to this page does not start it again.
	afterNavigate(({ to, type }) => {
		if (type !== 'popstate' && to?.url.hash === '#trailer' && f.trailers[0])
			play(f.trailers[0].videoId);
	});

	const description = $derived(
		f.synopsis
			? clip(f.synopsis, 155)
			: `${f.title}${f.year ? ` (${f.year})` : ''}: facts, credits and sources on MovieLoom.`
	);
	const ld = $derived({
		'@context': 'https://schema.org',
		'@type': show ? 'TVSeries' : 'Movie',
		name: f.title,
		...(f.titleOriginal ? { alternateName: f.titleOriginal } : {}),
		...(f.year ? { datePublished: f.tmdb?.releaseDate ?? String(f.year) } : {}),
		...(f.posterUrl ? { image: f.posterUrl } : {}),
		...(f.synopsis ? { description: f.synopsis } : {}),
		...(f.genres.length ? { genre: f.genres } : {}),
		...(show?.seasons.length
			? { numberOfSeasons: show.seasons.length, numberOfEpisodes: show.episodes }
			: {}),
		...(makers.length
			? {
					[show ? 'creator' : 'director']: makers.map((name) => ({ '@type': 'Person', name }))
				}
			: {})
	});
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

<SeoHead
	title="{f.title}{f.year ? ` (${f.year})` : ''}"
	{description}
	url={page.url.origin + titleHref(f)}
	image={f.posterUrl ?? f.backdropUrl}
	{ld}
/>

<!-- One film per instance: moving to another film starts its artwork, actions and trailer afresh. -->
{#key f.id}
	<FilmHero film={f} logoUrl={f.logoUrl}>
		{#if f.genres.length}
			<ul class="flex flex-wrap gap-x-4 gap-y-1 text-base font-semibold">
				{#each f.genres.slice(0, 4) as g (g)}
					<li>
						<a
							href="/discover?type={f.kind === 'show' ? 'tv' : 'movies'}&genre={encodeURIComponent(
								g
							)}"
							class="no-underline hover:underline"
						>
							{genreLabel(g)}
						</a>
					</li>
				{/each}
			</ul>
		{/if}

		<div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-semibold">
			{#if f.year}<span>{f.year}</span>{/if}
			{#if f.mini}
				<span>Miniseries</span>
			{:else if f.seasons}
				<span>{count(f.seasons, 'season')}</span>
			{/if}
			{#if show?.episodes}<span>{count(show.episodes, 'episode')}</span>{/if}
			{#if runtime}<span>{runtime}{show ? ' an episode' : ''}</span>{/if}
			<ExternalRating rating={f.rating} certification={f.certification} />
		</div>

		{#if makers.length}
			<p class="text-sm text-ink-soft/85">
				{show ? 'Created' : 'Directed'} by
				{#each makers.slice(0, 3) as name, i (name)}{i ? ', ' : ''}<a
						href={personHref(name, f.personIds[name])}
						class="font-semibold text-ink no-underline hover:underline"
					>
						{name}
					</a>{/each}
			</p>
		{/if}

		{#if about}
			<div>
				<p class="line-clamp-6 max-w-[62ch] text-base leading-relaxed text-ink-soft">
					{about.text}
				</p>
				<p class="mt-1.5 text-xs text-ink-muted">
					Synopsis from
					<a href={about.url} rel="noopener noreferrer" class="underline hover:text-ink">
						{about.from}
					</a>{about.license ? ` (${about.license})` : ''}
				</p>
			</div>
		{/if}

		<FilmActions film={f} signedIn={data.signedIn} initial={data.state}>
			{#snippet lead()}
				{#if f.trailers.length}
					<Button variant="primary" size="lg" onclick={() => play(f.trailers[0].videoId)}>
						<Icon name="play" size={18} filled /> Watch trailer
					</Button>
				{/if}
			{/snippet}
		</FilmActions>

		{#snippet aside()}
			{#if facts.length || collection}
				<dl class="grid grid-cols-2 gap-x-8 gap-y-3.5 text-sm lg:w-64 lg:grid-cols-1">
					{#each facts as [label, value] (label)}
						<div>
							<dt class="text-ink-muted">{label}</dt>
							<dd class="font-semibold [overflow-wrap:anywhere]">{value}</dd>
						</div>
					{/each}
					{#if collection}
						<div>
							<dt class="text-ink-muted">Part of</dt>
							<dd>
								<a href={collection.href} class="font-semibold underline">{collection.name}</a>
							</dd>
						</div>
					{/if}
				</dl>
			{/if}
		{/snippet}
	</FilmHero>

	{#if show?.seasons.length}<SeasonList seasons={show.seasons} />{/if}

	{#if cast.length}<CastRail {cast} ids={f.personIds} />{/if}

	{#if f.trailers.length}
		<section aria-labelledby="trailers-h" class="page-x py-(--space-shelf)">
			<h2 id="trailers-h" class="mb-4 text-xl">{f.trailers.length > 1 ? 'Trailers' : 'Trailer'}</h2>
			<ul class="flex flex-wrap gap-3.5">
				{#each f.trailers as t, i (t.videoId)}
					<li class="w-full max-w-[27rem] sm:w-[38vw] lg:w-[25.5vw]">
						<!-- The picture is the film's own still: nothing is asked of YouTube until play is pressed. -->
						<button
							type="button"
							onclick={() => play(t.videoId)}
							class="group relative block w-full overflow-hidden rounded-md text-left"
						>
							<Poster film={i % 2 ? f : { ...f, cardUrl: null }} kind="backdrop" decorative />
							<span class="scrim-bottom absolute inset-0"></span>
							<span
								class="absolute inset-0 m-auto grid size-14 place-items-center rounded-full bg-ink/90 text-canvas transition-transform duration-(--duration-base) ease-projector motion-safe:group-hover:scale-110"
							>
								<Icon name="play" size={22} filled />
							</span>
							<span class="absolute inset-x-4 bottom-3.5 grid">
								<span class="text-sm font-semibold">
									Play {t.status === 'official' ? 'official trailer' : 'filmmaker’s trailer'}
								</span>
								{#if t.channel}<span class="text-sm text-ink-soft/85">{t.channel}</span>{/if}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if collection && others.length}
		<Rail
			title="More from {collection.name}"
			href={collection.href}
			hrefLabel="Full viewing order"
			note={collection.watched
				? `You have watched ${watched} of ${collection.films.length}.`
				: undefined}
		>
			{#each others as film, i (film.id)}
				<li class="relative w-[clamp(8.5rem,14.5vw,16rem)] shrink-0 snap-start">
					<FilmCard {film} defer={i >= 4} sizes="(min-width: 1024px) 14.5vw, 38vw" />
					{#if seen(film.id)}
						<WatchedMark />
					{/if}
				</li>
			{/each}
		</Rail>
	{/if}

	{#if similar.length}
		<Shelf
			shelf={{
				id: 'related',
				title: 'You might also like',
				reason: 'Titles our sources link to this one.',
				films: similar
			}}
		/>
	{/if}

	<SourcesList sources={f.sources} canon={f.canon} />
{/key}

<dialog
	bind:this={dlg}
	aria-label="{f.title} trailer"
	onclose={() => (playing = null)}
	onclick={(e) => {
		if (e.target === dlg) dlg?.close();
	}}
	class="fixed inset-0 m-auto w-[min(72rem,100vw-1.5rem,(100dvh-9rem)*16/9)] max-w-none overflow-visible bg-transparent p-0 text-ink backdrop:bg-canvas/90 backdrop:backdrop-blur-md"
>
	<div class="mb-3 flex items-center justify-between gap-4">
		<p class="truncate font-semibold">{f.title}</p>
		<IconButton icon="close" label="Close trailer" onclick={() => dlg?.close()} />
	</div>
	{#if playing}<TrailerEmbed videoId={playing} title={f.title} autoplay />{/if}
</dialog>
