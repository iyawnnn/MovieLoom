<script lang="ts">
	import { onImageError } from '../ui/attach.ts';
	import type { HeroFilm } from '../types';
	import Icon from '../ui/Icon.svelte';
	import Badge from './Badge.svelte';
	import IconButton from './IconButton.svelte';
	import { genreLabel } from '#lib/genres.ts';
	import { loginHref, postLibrary } from '../library-client';
	import { openQuickView } from '../quickview.svelte.ts';
	import { page } from '$app/state';
	import Button from './Button.svelte';

	// The original MovieLoom hero: full-bleed backdrop under a dark scrim, "what's on the screen" rail with a counter,
	// big title and overview, and a footer with wide arrow buttons, the cast and the two actions.
	const EVERY_MS = 7000;
	const FADE_MS = 600;

	let { films, signedIn = false }: { films: HeroFilm[]; signedIn?: boolean } = $props();

	let index = $state(0);
	let paused = $state(false);
	// A visible stop for auto-rotation (WCAG 2.2.2); hover and focus pause it as well.
	let stopped = $state(false);
	// Backdrops that fail to load fall back to the dark canvas, never a broken-image icon.
	let broken = $state<Record<string, boolean>>({});

	const film = $derived(films[index]);
	const meta = $derived(
		[film.year, ...film.genres.slice(0, 3).map(genreLabel)]
			.filter((x) => x != null && x !== '')
			.join(' · ')
	);
	// Watchlist from the hero: the hero does not know the viewer's state, so it only adds, then offers to undo.
	let added = $state<Record<string, boolean>>({});
	let saving = $state(false);
	let note = $state('');
	async function toggleWatchlist() {
		const on = !added[film.id];
		saving = true;
		note = '';
		try {
			await postLibrary({ action: 'watchlist', filmId: film.id, on });
			added[film.id] = on;
			note = on
				? `${film.title} added to your watchlist.`
				: `${film.title} removed from your watchlist.`;
		} catch (e) {
			note = e instanceof Error ? e.message : 'That did not save. Try again.';
		} finally {
			saving = false;
		}
	}
	const initials = (name: string) =>
		name
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((w) => w[0]?.toUpperCase())
			.join('');
	const more = $derived(Math.max(0, film.castTotal - film.cast.length));

	function go(to: number) {
		index = (to + films.length) % films.length;
	}

	$effect(() => {
		if (
			paused ||
			stopped ||
			films.length < 2 ||
			matchMedia('(prefers-reduced-motion: reduce)').matches
		)
			return;
		const t = setInterval(() => go(index + 1), EVERY_MS);
		return () => clearInterval(t);
	});
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic -->
<section
	aria-roledescription="carousel"
	aria-label="Featured films"
	class="relative isolate flex min-h-[26rem] items-center overflow-hidden sm:h-[min(34rem,72dvh)] sm:min-h-[30rem]"
	onmouseenter={() => (paused = true)}
	onmouseleave={() => (paused = false)}
	onfocusin={() => (paused = true)}
	onfocusout={() => (paused = false)}
>
	{#each films as f, i (f.id)}
		{#if f.backdropUrl && !broken[f.id] && [0, 1, films.length - 1].includes(Math.abs(i - index))}
			<img
				src={f.backdropUrl}
				alt=""
				width="1280"
				height="720"
				loading={i === 0 ? 'eager' : 'lazy'}
				fetchpriority={i === 0 ? 'high' : undefined}
				decoding="async"
				{@attach onImageError(() => (broken[f.id] = true))}
				style:transition-duration="{FADE_MS}ms"
				class="absolute inset-0 -z-20 size-full object-cover object-top transition-opacity ease-in-out {i ===
				index
					? 'opacity-100'
					: 'opacity-0'}"
			/>
		{/if}
	{/each}
	<div class="hero-scrim absolute inset-0 -z-10"></div>

	<div
		class="page-x grid w-full gap-x-8 gap-y-4 pt-4 pb-24 sm:pb-28 lg:grid-cols-[13rem_1fr] lg:items-center"
	>
		<aside class="flex items-center gap-x-4 gap-y-2 lg:flex-col lg:items-start lg:self-center">
			<p
				class="text-xs leading-tight font-extrabold tracking-[0.08em] text-ink/80 lg:text-base lg:whitespace-nowrap"
			>
				WHAT'S ON<br />THE SCREEN?
			</p>
			<div class="flex items-center gap-1.5" aria-hidden="true">
				<span
					class="grid size-7 place-items-center rounded-full bg-accent-deep text-xs font-bold text-accent-ink lg:size-8 lg:text-sm"
				>
					{index + 1}
				</span>
				<span class="text-ink/60">/</span>
				<span
					class="grid size-7 place-items-center rounded-full bg-ink/15 text-xs font-bold text-ink lg:size-8 lg:text-sm"
				>
					{films.length}
				</span>
			</div>
			<span class="sr-only">Film {index + 1} of {films.length}</span>
			{#if films.length > 1}
				<button
					type="button"
					onclick={() => (stopped = !stopped)}
					class="inline-flex min-h-11 items-center text-xs font-bold text-ink/80 hover:text-ink"
				>
					{stopped ? 'Resume' : 'Pause'}
				</button>
			{/if}
		</aside>

		<div class="grid max-w-3xl gap-3" aria-live={paused || stopped ? 'polite' : 'off'}>
			{#if film.mature}<div><Badge kind="mature" /></div>{/if}
			<h1
				class="text-display leading-[1.02] font-extrabold tracking-tight [overflow-wrap:anywhere] [text-shadow:0_4px_20px_rgb(0_0_0/0.5)]"
			>
				{film.title}
			</h1>
			{#if film.titleEn && film.titleEn !== film.title}
				<p class="-mt-1 text-sm text-ink-soft/80">{film.titleEn}</p>
			{/if}
			{#if meta}<p class="text-sm font-bold text-ink-soft">{meta}</p>{/if}
			{#if film.overview}
				<p class="line-clamp-3 max-w-[58ch] text-base leading-relaxed text-ink-soft/90">
					{film.overview}
				</p>
			{/if}
			<div class="mt-1 flex flex-wrap items-center gap-2">
				<Button variant="primary" onclick={() => openQuickView(film.id)}>
					<Icon name="info" size={16} /> Quick view
				</Button>
				{#if signedIn}
					<Button aria-pressed={!!added[film.id]} disabled={saving} onclick={toggleWatchlist}>
						<Icon name={added[film.id] ? 'check' : 'plus'} size={16} />
						{added[film.id] ? 'On your watchlist' : 'Watchlist'}
					</Button>
				{:else}
					<Button href={loginHref(page.url.pathname, page.url.search)}>
						<Icon name="plus" size={16} /> Watchlist
					</Button>
				{/if}
			</div>
			<p role="status" class="text-xs text-ink-soft empty:hidden">{note}</p>
		</div>
	</div>

	<div
		class="page-x absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 pb-4 sm:gap-6 sm:pb-6"
	>
		<div class="flex items-center gap-2">
			{#if films.length > 1}
				<IconButton icon="chevron-left" label="Previous film" onclick={() => go(index - 1)} />
				<IconButton icon="chevron-right" label="Next film" onclick={() => go(index + 1)} />
			{/if}
		</div>

		{#if film.cast.length}
			<div class="hidden items-center gap-3 xl:flex">
				<p class="text-xs font-bold text-ink-soft">Actors ({film.castTotal})</p>
				<ul class="flex items-center gap-1.5">
					{#each film.cast as name (name)}
						<li
							title={name}
							class="grid size-9 place-items-center rounded-full bg-raised text-xs font-bold text-ink ring-1 ring-ink/20"
						>
							<span aria-hidden="true">{initials(name)}</span>
							<span class="sr-only">{name}</span>
						</li>
					{/each}
					{#if more}
						<li
							class="grid h-9 min-w-9 place-items-center rounded-full bg-accent-deep px-2 text-xs font-bold text-accent-ink"
						>
							+{more}
						</li>
					{/if}
				</ul>
			</div>
		{/if}

		<div class="flex items-center gap-2">
			<Button href="/film/{film.id}" variant="secondary">Details</Button>
			<Button href="#shelves" variant="ghost">Browse</Button>
		</div>
	</div>
</section>

<style>
	/* A flat dark veil for legible text, with the page rising into it at the bottom so the shelves start cleanly. */
	.hero-scrim {
		background:
			linear-gradient(to top, #000 2%, rgb(0 0 0 / 0) 32%),
			linear-gradient(to right, rgb(0 0 0 / 0.78), rgb(0 0 0 / 0.25) 70%), rgb(0 0 0 / 0.25);
	}
</style>
