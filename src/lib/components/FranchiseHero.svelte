<script lang="ts">
	import type { Snippet } from 'svelte';
	import { artSrcset } from '../art.ts';
	import { onImageError } from '../ui/attach.ts';
	import Ambient from './Ambient.svelte';
	import Poster from './Poster.svelte';

	// A collection's opening, in the manner of FilmHero but shorter: the page's work is the order below it. The first still
	// that loads is shown, so one missing picture never leaves the hero empty; with none at all it closes up around a poster.
	let {
		name,
		stills,
		poster,
		children,
		aside
	}: {
		name: string;
		/** Backdrops, best first. */
		stills: string[];
		poster: string | null;
		children?: Snippet;
		aside?: Snippet;
	} = $props();

	let broken = $state<Record<string, boolean>>({});
	const still = $derived(stills.find((s) => !broken[s]) ?? null);
</script>

<Ambient src={still ?? poster} />

<header class="relative">
	{#if still}
		<div class="hero-still h-[clamp(27rem,44vw,44rem)]!" aria-hidden="true">
			{#key still}
				<img
					src={still}
					srcset={artSrcset(still, 'backdrop')}
					sizes="(min-width: 640px) 100vw, 180vw"
					alt=""
					width="1280"
					height="720"
					fetchpriority="high"
					decoding="async"
					referrerpolicy="no-referrer"
					{@attach onImageError(() => (broken[still] = true))}
					class="size-full object-cover object-[50%_22%]"
				/>
			{/key}
		</div>
	{/if}
	<div
		class="page-x grid gap-x-12 gap-y-6 pb-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end {still
			? 'pt-[clamp(6rem,11vw,13rem)]'
			: 'pt-6'}"
	>
		<div class="flex min-w-0 items-end gap-8">
			{#if !still && poster}
				<div class="hidden w-40 shrink-0 md:block">
					<Poster
						film={{ title: name, year: null, posterUrl: poster }}
						decorative
						priority
						sizes="10rem"
						class="shadow-pop"
					/>
				</div>
			{/if}
			<div class="grid max-w-[46rem] min-w-0 gap-3">{@render children?.()}</div>
		</div>
		{@render aside?.()}
	</div>
</header>
