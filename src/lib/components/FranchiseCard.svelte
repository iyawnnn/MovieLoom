<script lang="ts">
	import { onImageError } from '../ui/attach.ts';
	import type { FranchiseCard } from '#lib/server/franchise/queries.ts';
	import ArtBackdrop from './ArtBackdrop.svelte';

	// One collection as a landscape banner: artwork behind, name and film count in front. `featured` is the larger
	// treatment for a universe on the index page, with a short fan of posters.
	let {
		franchise: f,
		featured = false,
		compact = false,
		level = 'h2'
	}: {
		franchise: FranchiseCard;
		featured?: boolean;
		compact?: boolean;
		/** Heading level of the name: h3 when the card sits under a section heading. */
		level?: 'h2' | 'h3';
	} = $props();
	const universe = $derived(f.kind === 'universe');
	// The fan is decoration: a poster that does not load just drops out, no placeholder.
	let gone = $state<Record<string, boolean>>({});
	const fan = $derived(f.posters.filter((p) => !gone[p.posterUrl]).slice(0, 4));
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; slugs are dynamic -->
<a
	href={f.href ?? `/franchises/${f.slug}`}
	class="group relative isolate flex overflow-hidden rounded-lg bg-surface no-underline {featured
		? 'min-h-56 md:min-h-72'
		: compact
			? 'aspect-video'
			: 'aspect-video'}"
>
	<div
		class="absolute inset-0 -z-10 transition-transform duration-500 ease-projector motion-safe:group-hover:scale-[1.04]"
	>
		<ArtBackdrop src={f.backdropUrl} seed={f.slug} />
	</div>
	<div class="card-scrim absolute inset-0 -z-10"></div>

	{#if featured && fan.length}
		<ul class="absolute top-4 right-4 hidden -space-x-4 md:flex" aria-hidden="true">
			{#each fan as p, i (p.posterUrl)}
				<li
					class="aspect-[2/3] w-16 overflow-hidden rounded-sm bg-raised shadow-lift ring-1 ring-ink/15"
					style="z-index: {10 - i}"
				>
					<img
						src={p.posterUrl}
						alt=""
						width="64"
						height="96"
						loading="lazy"
						decoding="async"
						{@attach onImageError(() => (gone[p.posterUrl] = true))}
						class="size-full object-cover"
					/>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="mt-auto grid gap-0.5 p-3.5 {featured ? 'md:p-5' : ''}">
		{#if universe}
			<p class="text-xs font-bold text-accent-strong">Universe</p>
		{/if}
		<svelte:element
			this={level}
			class="leading-tight font-extrabold [overflow-wrap:anywhere] {featured
				? 'text-3xl'
				: 'text-lg'}"
		>
			{f.name}
		</svelte:element>
		{#if featured}
			<p class="line-clamp-2 max-w-[60ch] text-sm text-ink-soft/90">{f.description}</p>
		{/if}
		<p class="text-xs font-semibold text-ink-soft">
			{f.films}
			{f.films === 1 ? 'film' : 'films'}{#if f.entries > f.films}, {f.entries - f.films} more entries{/if}
		</p>
	</div>
</a>

<style>
	.card-scrim {
		background: linear-gradient(
			to top,
			rgb(0 0 0 / 0.92) 6%,
			rgb(0 0 0 / 0.4) 55%,
			rgb(0 0 0 / 0.1)
		);
	}
</style>
