<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { artSize, artSrcset } from '#lib/art.ts';
	import { genreLabel } from '#lib/genres.ts';
	import { runLabel, titleHref } from '#lib/media.ts';
	import { loginHref, postLibrary } from '../library-client';
	import { forgetStates } from '../library-state.svelte';
	import type { HeroFilm } from '../types';
	import { onImageError } from '../ui/attach.ts';
	import Icon from '../ui/Icon.svelte';
	import Ambient from './Ambient.svelte';
	import Button from './Button.svelte';
	import IconButton from './IconButton.svelte';
	import TitleArt from './TitleArt.svelte';

	// One framed picture at a time, lit by its own colours (Ambient), with the film's title artwork on it. The row of stills
	// both shows what is next and counts down to it: the bar inside the current one is the timer.
	let {
		films,
		signedIn = false,
		ranks = {}
	}: {
		films: HeroFilm[];
		signedIn?: boolean;
		/** Film id to its place in this week's Top 10 row, when it is there. */
		ranks?: Record<string, number>;
	} = $props();

	const EVERY = '8s';
	let index = $state(0);
	let hovered = $state(false);
	// A visible stop (WCAG 2.2.2). Reduced motion starts stopped; hover and focus only hold the timer.
	let playing = $state(false);
	let broken = $state<Record<string, boolean>>({});
	let seen = $state<Record<number, boolean>>({ 0: true });
	const film = $derived(films[index]);
	const still = (f: HeroFilm) => (f.backdropUrl && !broken[f.id] ? f.backdropUrl : null);

	onMount(() => {
		playing = films.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
		// The first picture is what the visitor waits for; the second is fetched only once the page has settled.
		const t = setTimeout(() => (seen[1] = true), 2500);
		return () => clearTimeout(t);
	});
	function go(to: number) {
		index = (to + films.length) % films.length;
		seen[index] = true;
		seen[(index + 1) % films.length] = true;
	}

	// The hero does not know the viewer's library, so this only adds, then offers to take it back.
	let added = $state<Record<string, boolean>>({});
	let saving = $state(false);
	let note = $state('');
	async function toggleWatchlist() {
		const { id, title } = film;
		const on = !added[id];
		saving = true;
		note = '';
		try {
			await postLibrary({ action: 'watchlist', filmId: id, on });
			forgetStates();
			added[id] = on;
			note = on ? `${title} added to your watchlist.` : `${title} removed from your watchlist.`;
		} catch (e) {
			note = e instanceof Error ? e.message : 'That did not save. Try again.';
		} finally {
			saving = false;
		}
	}
</script>

<Ambient src={still(film)} />

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic -->
<section
	aria-roledescription="carousel"
	aria-label="Featured titles"
	class="page-x pt-1 pb-3"
	onmouseenter={() => (hovered = true)}
	onmouseleave={() => (hovered = false)}
	onfocusin={() => (hovered = true)}
	onfocusout={() => (hovered = false)}
>
	<div
		class="hero-frame flex h-[min(38rem,calc(100svh-9.5rem))] min-h-[27rem] flex-col justify-end sm:h-[clamp(29rem,38vw,45rem)] sm:max-h-[calc(100svh-6.5rem)]"
	>
		{#each films as f, i (f.id)}
			{#if still(f) && seen[i]}
				<img
					src={still(f)}
					srcset={artSrcset(still(f)!, 'backdrop')}
					sizes="(min-width: 640px) 92vw, 180vw"
					alt=""
					width="1280"
					height="720"
					loading={i === 0 ? 'eager' : undefined}
					fetchpriority={i === 0 ? 'high' : 'low'}
					decoding="async"
					referrerpolicy="no-referrer"
					{@attach onImageError(() => (broken[f.id] = true))}
					class="absolute inset-0 -z-20 size-full object-cover object-[50%_22%] transition-opacity duration-(--duration-slow) ease-in-out {i ===
					index
						? 'opacity-100'
						: 'opacity-0'}"
				/>
			{/if}
		{/each}
		<div class="hero-scrim absolute inset-0 -z-10"></div>

		<div class="grid gap-3.5 px-5 pb-5 sm:px-[3.4%] sm:pb-[2.8%]">
			<div class="grid max-w-[36rem] gap-3" aria-live={playing ? 'off' : 'polite'}>
				<h1 class="mb-1">
					{#key film.id}<TitleArt title={film.title} logoUrl={film.logoUrl} />{/key}
				</h1>
				{#if ranks[film.id]}
					<p class="text-sm font-semibold sm:text-base">
						Number {ranks[film.id]} in this week’s Top 10 {film.kind === 'show'
							? 'TV shows'
							: 'movies'}
					</p>
				{/if}
				<ul class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-ink-soft">
					{#if film.rating}
						<li class="inline-flex items-center gap-1.5">
							<span class="text-gold"><Icon name="star" size={14} filled /></span>
							<span class="sr-only">Rated</span>
							{film.rating.score.toFixed(1)}
							<span class="font-normal text-ink-soft/80">{film.rating.source}</span>
						</li>
					{/if}
					{#if film.year}<li>{film.year}</li>{/if}
					{#if film.kind === 'show'}<li>{runLabel(film) ?? 'TV show'}</li>{/if}
					{#each film.genres.slice(0, 3) as g (g)}<li>{genreLabel(g)}</li>{/each}
				</ul>
				{#if film.overview}
					<p class="line-clamp-2 max-w-[58ch] text-sm leading-relaxed text-ink-soft sm:text-base">
						{film.overview}
					</p>
				{/if}
			</div>

			<div
				class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 max-sm:[&>:first-child]:w-full max-sm:[&>:first-child>.rounded-full:not(.size-12)]:grow"
			>
				<div class="flex flex-wrap items-center gap-2.5">
					{#if film.hasTrailer}
						<Button variant="primary" size="lg" href="{titleHref(film)}#trailer">
							<Icon name="play" size={18} filled /> Watch trailer
						</Button>
					{/if}
					<Button
						variant={film.hasTrailer ? 'secondary' : 'primary'}
						size="lg"
						class={film.hasTrailer ? 'backdrop-blur-md' : ''}
						href={titleHref(film)}
					>
						<Icon name="info" size={18} /> View details
					</Button>
					{#if signedIn}
						<IconButton
							icon={added[film.id] ? 'check' : 'plus'}
							label={added[film.id]
								? `Remove ${film.title} from your watchlist`
								: `Add ${film.title} to your watchlist`}
							class="size-12 backdrop-blur-md"
							disabled={saving}
							onclick={toggleWatchlist}
						/>
					{:else}
						<a
							href={loginHref(page.url.pathname, page.url.search)}
							aria-label="Sign in to keep a watchlist"
							class="inline-grid size-12 place-items-center rounded-full bg-ink/12 backdrop-blur-md hover:bg-ink/20"
						>
							<Icon name="plus" />
						</a>
					{/if}
				</div>

				{#if films.length > 1}
					<div class="flex items-center gap-1 xl:gap-2.5">
						{#each films as f, i (f.id)}
							<button
								type="button"
								aria-label="Show {f.title}"
								aria-current={i === index ? 'true' : undefined}
								onclick={() => go(i)}
								class="group grid h-11 w-8 place-items-center rounded-md xl:h-auto xl:w-[clamp(6rem,7.4vw,9rem)]"
							>
								<span
									class="relative block h-1 w-full overflow-hidden rounded-full bg-ink/35 transition-opacity duration-(--duration-base) xl:aspect-video xl:h-auto xl:rounded-md xl:bg-raised xl:ring-2 {i ===
									index
										? 'xl:ring-ink'
										: 'xl:opacity-75 xl:ring-transparent xl:group-hover:opacity-100'}"
								>
									{#if still(f)}
										<img
											src={artSize(still(f)!, 300)}
											alt=""
											width="300"
											height="169"
											loading="lazy"
											decoding="async"
											referrerpolicy="no-referrer"
											class="hidden size-full object-cover xl:block"
										/>
									{/if}
									{#if i === index}
										<span
											class="absolute inset-0 overflow-hidden rounded-full xl:inset-x-2.5 xl:top-auto xl:bottom-2 xl:h-[3px] xl:bg-ink/35"
										>
											{#if playing}
												{#key index}
													<span
														class="bar block size-full rounded-full bg-ink"
														style:animation-duration={EVERY}
														style:animation-play-state={hovered ? 'paused' : 'running'}
														onanimationend={() => go(index + 1)}
													></span>
												{/key}
											{:else}
												<span class="block size-full rounded-full bg-ink"></span>
											{/if}
										</span>
									{/if}
								</span>
							</button>
						{/each}
						<IconButton
							icon={playing ? 'pause' : 'play'}
							label={playing ? 'Stop the slideshow' : 'Play the slideshow'}
							class="ml-1 backdrop-blur-md"
							onclick={() => (playing = !playing)}
						/>
					</div>
				{/if}
			</div>
			<p role="status" class="text-sm text-ink-soft empty:hidden">{note}</p>
		</div>
	</div>
</section>

<style>
	.bar {
		transform-origin: left;
		animation: fill linear both;
	}
	@keyframes fill {
		from {
			transform: scaleX(0);
		}
	}
</style>
