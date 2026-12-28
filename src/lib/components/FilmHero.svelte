<script lang="ts">
	import type { Snippet } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { artSrcset } from '../art.ts';
	import type { FilmSummary } from '../types';
	import { onImageError } from '../ui/attach.ts';
	import Icon from '../ui/Icon.svelte';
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

	// Back returns to where the visitor was, with its scroll and filters. Someone who landed here from outside has nowhere on
	// this site to go back to: for them it is a plain link to the catalog.
	let inApp = $state(false);
	afterNavigate(({ from }) => (inApp = from !== null));
	function back(e: MouseEvent) {
		if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		// The browser knows whether the entry before this one is ours; older ones do not say.
		const nav = (window as { navigation?: { canGoBack: boolean } }).navigation;
		if (!(nav ? nav.canGoBack : inApp)) return;
		e.preventDefault();
		history.back();
	}
</script>

<Ambient src={still ?? film.posterUrl} />

<section aria-label={film.kind === 'show' ? 'TV show' : 'Film'} class="relative">
	{#if still}
		<div class="hero-still" aria-hidden="true">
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
		</div>
	{/if}
	<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
	<div class="page-x absolute inset-x-0 top-2 z-10">
		<a
			href="/discover"
			onclick={back}
			class="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-canvas/50 pr-4 pl-2.5 text-sm font-semibold no-underline ring-1 ring-ink/12 backdrop-blur-md transition-colors duration-(--duration-fast) ring-inset hover:bg-ink/18"
		>
			<Icon name="chevron-left" size={18} />
			Back
		</a>
	</div>
	<div
		class="page-x grid gap-x-12 gap-y-8 pb-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end {still
			? 'pt-[clamp(11rem,22vw,24rem)]'
			: 'pt-20'}"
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
