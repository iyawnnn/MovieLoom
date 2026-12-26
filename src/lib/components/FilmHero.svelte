<script lang="ts">
	import type { Snippet } from 'svelte';
	import { artSrcset } from '../art.ts';
	import type { FilmSummary } from '../types';
	import { onImageError } from '../ui/attach.ts';
	import Ambient from './Ambient.svelte';
	import Badge from './Badge.svelte';
	import Poster from './Poster.svelte';

	// A film's opening: its still in the same frame as the home hero, the poster and the facts laid over the lower part.
	let { film, children }: { film: FilmSummary; children?: Snippet } = $props();

	let failed = $state(false);
	const still = $derived(failed ? null : film.backdropUrl);
</script>

<Ambient src={still ?? film.posterUrl} />

<section aria-label="Film" class="page-x pt-1">
	<div
		class="hero-frame flex items-end {still
			? 'min-h-[30rem] sm:min-h-[clamp(30rem,38vw,44rem)]'
			: 'bg-transparent!'}"
	>
		{#if still}
			<img
				src={still}
				srcset={artSrcset(still, 'backdrop')}
				sizes="(min-width: 640px) 92vw, 180vw"
				alt=""
				width="1280"
				height="720"
				fetchpriority="high"
				decoding="async"
				referrerpolicy="no-referrer"
				{@attach onImageError(() => (failed = true))}
				class="absolute inset-0 -z-20 size-full object-cover object-[50%_22%]"
			/>
			<div class="hero-scrim absolute inset-0 -z-10"></div>
		{/if}
		<div
			class="grid w-full gap-7 px-5 pt-40 pb-6 sm:px-[3.4%] sm:pb-[2.8%] md:grid-cols-[clamp(9rem,14vw,15rem)_minmax(0,1fr)] md:items-end {still
				? ''
				: 'pt-8!'}"
		>
			<div class="hidden md:block">
				<Poster {film} priority sizes="15rem" class="shadow-pop" />
			</div>
			<div class="grid max-w-3xl gap-3">
				{#if film.tier === 'B'}
					<div class="flex flex-wrap gap-2"><Badge kind="not-rated" /></div>
				{/if}
				<h1
					class="text-display leading-[1.02] [overflow-wrap:anywhere] [text-shadow:0_4px_24px_rgb(0_0_0/0.5)]"
				>
					{film.title}
				</h1>
				{#if film.titleOriginal}
					<p class="-mt-1 text-base text-ink-soft/85">{film.titleOriginal}</p>
				{/if}
				{@render children?.()}
			</div>
		</div>
	</div>
</section>
