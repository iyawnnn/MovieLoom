<script lang="ts">
	import type { Snippet } from 'svelte';
	import { artSrcset } from '../art.ts';
	import type { FilmSummary } from '../types';
	import { onImageError } from '../ui/attach.ts';
	import Ambient from './Ambient.svelte';
	import Poster from './Poster.svelte';
	import TitleArt from './TitleArt.svelte';

	// A film's opening. Its still runs edge to edge behind the header and dissolves into the page's ambient light; the facts
	// sit on the dark lower left and a quiet fact list on the right.
	let {
		film,
		logoUrl,
		children,
		aside
	}: {
		film: FilmSummary;
		logoUrl: string | null;
		children?: Snippet;
		aside?: Snippet;
	} = $props();

	let failed = $state(false);
	const still = $derived(failed ? null : film.backdropUrl);
</script>

<Ambient src={still ?? film.posterUrl} />

<section aria-label="Film" class="relative">
	{#if still}
		<div class="still absolute inset-x-0 top-[calc(var(--header-h)*-1)] -z-10" aria-hidden="true">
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
				{@attach onImageError(() => (failed = true))}
				class="size-full object-cover object-[50%_20%]"
			/>
			<div class="shade absolute inset-0"></div>
		</div>
	{/if}
	<div
		class="page-x grid gap-x-12 gap-y-8 pb-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end {still
			? 'pt-[clamp(11rem,22vw,24rem)]'
			: 'pt-8'}"
	>
		<div class="flex items-end gap-8">
			{#if !still}
				<div class="hidden w-52 shrink-0 md:block">
					<Poster {film} decorative priority sizes="13rem" class="shadow-pop" />
				</div>
			{/if}
			<div class="grid max-w-[44rem] min-w-0 gap-4">
				<h1><TitleArt title={film.title} {logoUrl} /></h1>
				{@render children?.()}
			</div>
		</div>
		{@render aside?.()}
	</div>
</section>

<style>
	.still {
		height: clamp(30rem, 58vw, 58rem);
		mask-image: linear-gradient(to bottom, #000 45%, transparent);
	}
	/* Dark at the header, on the left where the text is, and towards the bottom; clear in the middle of the picture. */
	.shade {
		background:
			linear-gradient(to bottom, rgb(9 9 11 / 0.6), transparent 9rem),
			linear-gradient(to right, rgb(9 9 11 / 0.82), rgb(9 9 11 / 0.35) 45%, transparent 75%),
			linear-gradient(to top, rgb(9 9 11 / 0.85) 25%, transparent 75%);
	}
</style>
