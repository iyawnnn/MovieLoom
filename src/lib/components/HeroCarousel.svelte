<script lang="ts">
	import type { HeroFilm } from '../types';
	import Icon from '../ui/Icon.svelte';
	import Badge from './Badge.svelte';
	import { genreLabel } from '#lib/genres.ts';

	// The original MovieLoom hero: full-bleed backdrop under a dark scrim, "what's on the screen" rail with a counter,
	// big title and overview, and a footer with wide arrow buttons, the cast and the two actions.
	const EVERY_MS = 7000;
	const FADE_MS = 600;

	let { films }: { films: HeroFilm[] } = $props();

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
			.join(', ')
	);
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

	const round =
		'inline-flex items-center justify-center rounded-2xl border border-ink/20 text-ink no-underline backdrop-blur-sm transition-colors duration-(--duration-fast)';
	const quiet = 'bg-canvas/60 hover:bg-ink/10';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic -->
<section
	aria-roledescription="carousel"
	aria-label="Featured films"
	class="relative isolate flex min-h-[max(30rem,calc(100dvh-10.5rem))] items-center overflow-hidden sm:h-[min(46rem,88dvh)] sm:min-h-[34rem]"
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
				onerror={() => (broken[f.id] = true)}
				style:transition-duration="{FADE_MS}ms"
				class="absolute inset-0 -z-20 size-full object-cover transition-opacity ease-in-out {i ===
				index
					? 'opacity-100'
					: 'opacity-0'}"
			/>
		{/if}
	{/each}
	<div class="hero-scrim absolute inset-0 -z-10"></div>

	<div
		class="page-x grid w-full gap-x-8 gap-y-5 pt-6 pb-36 sm:pb-40 lg:grid-cols-[16.5rem_1fr] lg:items-center"
	>
		<aside class="flex items-center gap-x-5 gap-y-3 lg:flex-col lg:items-start lg:self-center">
			<p
				class="text-sm leading-tight font-bold tracking-[0.06em] text-ink/85 lg:text-xl lg:whitespace-nowrap xl:text-[1.65rem]"
			>
				WHAT'S ON<br />THE SCREEN?
			</p>
			<div class="flex items-center gap-2" aria-hidden="true">
				<span
					class="grid size-9 place-items-center rounded-full bg-accent-deep text-sm font-bold text-accent-ink lg:size-10 lg:text-base"
				>
					{index + 1}
				</span>
				<span class="text-ink/70">/</span>
				<span
					class="grid size-9 place-items-center rounded-full border border-line bg-raised text-sm font-bold text-ink lg:size-10 lg:text-base"
				>
					{films.length}
				</span>
			</div>
			<span class="sr-only">Film {index + 1} of {films.length}</span>
			{#if films.length > 1}
				<button
					type="button"
					onclick={() => (stopped = !stopped)}
					class="inline-flex min-h-11 items-center text-sm font-semibold text-ink/80 hover:text-ink"
				>
					{stopped ? 'Resume' : 'Pause'}
				</button>
			{/if}
		</aside>

		<div class="grid max-w-4xl gap-4" aria-live={paused || stopped ? 'polite' : 'off'}>
			{#if film.mature}<div><Badge kind="mature" /></div>{/if}
			<h1
				class="text-[clamp(2.5rem,1.2rem+5.2vw,5rem)] leading-none font-bold tracking-tight [overflow-wrap:anywhere] [text-shadow:0_6px_22px_rgb(0_0_0/0.45)]"
			>
				{film.title}
			</h1>
			{#if film.titleEn && film.titleEn !== film.title}
				<p class="text-lg text-ink-muted">{film.titleEn}</p>
			{/if}
			{#if meta}<p class="text-base font-semibold text-ink">{meta}</p>{/if}
			{#if film.overview}
				<p
					class="line-clamp-4 max-w-[62ch] text-lg leading-relaxed font-light text-ink/90 md:line-clamp-none md:text-xl"
				>
					{film.overview}
				</p>
			{/if}
		</div>
	</div>

	<div
		class="page-x absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 pb-8 sm:gap-6 sm:pb-10"
	>
		<div class="flex items-center gap-3 sm:gap-5">
			{#if films.length > 1}
				<button
					type="button"
					aria-label="Previous film"
					onclick={() => go(index - 1)}
					class="{round} {quiet} h-14 w-14 sm:h-16 sm:w-28"
				>
					<Icon name="chevron-left" size={24} />
				</button>
				<button
					type="button"
					aria-label="Next film"
					onclick={() => go(index + 1)}
					class="{round} {quiet} h-14 w-14 sm:h-16 sm:w-28"
				>
					<Icon name="chevron-right" size={24} />
				</button>
			{/if}
		</div>

		{#if film.cast.length}
			<div class="hidden items-center gap-3 xl:flex">
				<p class="text-sm font-bold text-ink">Actors ({film.castTotal})</p>
				<ul class="flex items-center gap-2">
					{#each film.cast as name (name)}
						<li
							title={name}
							class="grid size-11 place-items-center rounded-full border-2 border-ink/15 bg-raised text-xs font-bold text-ink shadow-lift"
						>
							<span aria-hidden="true">{initials(name)}</span>
							<span class="sr-only">{name}</span>
						</li>
					{/each}
					{#if more}
						<li
							class="grid h-11 min-w-11 place-items-center rounded-full bg-accent-deep px-2.5 text-xs font-bold text-accent-ink"
						>
							+{more}
						</li>
					{/if}
				</ul>
			</div>
		{/if}

		<div class="flex items-center gap-3 sm:gap-5">
			<a
				href="/film/{film.id}"
				class="{round} h-14 min-w-20 border-accent-deep bg-accent-deep px-4 text-base font-bold hover:brightness-110 sm:h-16 sm:min-w-28 sm:px-5 sm:text-lg"
			>
				Details
			</a>
			<a
				href="#shelves"
				class="{round} {quiet} h-14 min-w-20 px-4 text-base font-bold sm:h-16 sm:min-w-28 sm:px-5 sm:text-lg"
			>
				Browse
			</a>
		</div>
	</div>
</section>

<style>
	/* The original scrim (black at 60%) with the page canvas rising into it at the bottom, so the shelves start cleanly. */
	.hero-scrim {
		background: linear-gradient(to top, #0a0a0a 2%, rgb(10 10 10 / 0) 28%), rgb(0 0 0 / 0.6);
	}
</style>
