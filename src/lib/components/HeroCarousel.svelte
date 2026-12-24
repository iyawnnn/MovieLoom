<script lang="ts">
	import type { FilmSummary } from '../types';
	import Button from './Button.svelte';
	import IconButton from './IconButton.svelte';
	import Badge from './Badge.svelte';
	import { genreLabel } from '#lib/genres.ts';

	/** Rotation is off for people who asked for less motion, and while the carousel has focus or the pointer. */
	const EVERY_MS = 7000;

	let { films }: { films: FilmSummary[] } = $props();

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
			.join('  ·  ')
	);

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

<section
	aria-roledescription="carousel"
	aria-label="Featured films"
	class="relative isolate flex min-h-[72dvh] items-end overflow-hidden md:min-h-[82dvh]"
	onmouseenter={() => (paused = true)}
	onmouseleave={() => (paused = false)}
	onfocusin={() => (paused = true)}
	onfocusout={() => (paused = false)}
>
	{#each films as f, i (f.id)}
		{#if f.backdropUrl && !broken[f.id] && Math.abs(i - index) <= 1}
			<img
				src={f.backdropUrl}
				alt=""
				width="1280"
				height="720"
				loading={i === 0 ? 'eager' : 'lazy'}
				fetchpriority={i === 0 ? 'high' : undefined}
				decoding="async"
				onerror={() => (broken[f.id] = true)}
				class="absolute inset-0 -z-10 size-full object-cover transition-opacity duration-700 {i ===
				index
					? 'opacity-100'
					: 'opacity-0'}"
			/>
		{/if}
	{/each}
	<div class="hero-scrim absolute inset-0 -z-10"></div>

	<div class="page-x grid w-full gap-5 pt-16 pb-10 md:pb-14">
		<div class="grid max-w-3xl gap-4" aria-live={paused ? 'polite' : 'off'}>
			{#if film.mature}<div><Badge kind="mature" /></div>{/if}
			<h1 class="text-display leading-[0.98] font-extrabold [overflow-wrap:anywhere]">
				{film.title}
			</h1>
			{#if film.titleEn && film.titleEn !== film.title}
				<p class="text-lg text-ink-muted">{film.titleEn}</p>
			{/if}
			{#if meta}<p class="text-base font-semibold text-ink">{meta}</p>{/if}
			<div class="flex flex-wrap gap-3 pt-2">
				<Button href="/film/{film.id}" variant="primary" class="min-h-12 px-7 text-base">
					Details
				</Button>
				<Button href="/browse" class="min-h-12 px-7 text-base">Browse all</Button>
			</div>
		</div>

		{#if films.length > 1}
			<div class="flex flex-wrap items-center gap-x-3">
				<IconButton icon="chevron-left" label="Previous film" onclick={() => go(index - 1)} />
				<IconButton icon="chevron-right" label="Next film" onclick={() => go(index + 1)} />
				<div class="ml-2 flex items-center" role="group" aria-label="Choose a film">
					{#each films as f, i (f.id)}
						<button
							type="button"
							aria-label="{f.title}, {i + 1} of {films.length}"
							aria-current={i === index ? 'true' : undefined}
							onclick={() => go(i)}
							class="group grid size-11 place-items-center"
						>
							<span
								class="h-1.5 rounded-full transition-all duration-(--duration-base) {i === index
									? 'w-8 bg-accent'
									: 'w-3 bg-ink/40 group-hover:bg-ink/70'}"
							></span>
						</button>
					{/each}
				</div>
				<button
					type="button"
					aria-pressed={stopped}
					onclick={() => (stopped = !stopped)}
					class="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-ink hover:text-accent-strong"
				>
					{stopped ? 'Resume' : 'Pause'}
				</button>
			</div>
		{/if}
	</div>
</section>

<style>
	.hero-scrim {
		background:
			linear-gradient(to top, #0a0a0a 4%, rgb(10 10 10 / 0.55) 45%, rgb(10 10 10 / 0.35)),
			linear-gradient(to right, rgb(10 10 10 / 0.75), transparent 65%);
	}
</style>
