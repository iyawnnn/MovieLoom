<script lang="ts">
	import type { FranchiseCard } from '#lib/server/franchise/queries.ts';
	import ArtBackdrop from './ArtBackdrop.svelte';
	import Poster from './Poster.svelte';

	// One collection as a landscape picture with its name on it. `featured` is the larger treatment for a universe on the
	// index page, with a row of its posters.
	let {
		franchise: f,
		featured = false,
		level = 'h2'
	}: {
		franchise: FranchiseCard;
		featured?: boolean;
		/** Heading level of the name: h3 when the card sits under a section heading. */
		level?: 'h2' | 'h3';
	} = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; slugs are dynamic -->
<a
	href={f.href ?? `/franchises/${f.slug}`}
	class="group relative isolate flex overflow-hidden bg-surface no-underline shadow-lift {featured
		? 'min-h-72 rounded-xl md:min-h-[26rem]'
		: 'aspect-video rounded-md'}"
>
	<div
		class="absolute inset-0 -z-10 transition-transform duration-500 ease-projector motion-safe:group-hover:scale-[1.03]"
	>
		<ArtBackdrop
			src={f.backdropUrl}
			seed={f.slug}
			sizes={featured ? '(min-width: 768px) 46vw, 100vw' : undefined}
		/>
	</div>
	<div class="scrim absolute inset-0 -z-10"></div>
	<span
		class="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-ink/8 transition-shadow duration-(--duration-base) ring-inset group-hover:ring-ink/35"
	></span>

	<div class="mt-auto grid w-full gap-1 p-4 {featured ? 'gap-2 md:p-7' : ''}">
		<svelte:element
			this={level}
			class="leading-tight [overflow-wrap:anywhere] {featured ? 'text-3xl' : 'text-lg'}"
		>
			{f.name}
		</svelte:element>
		{#if featured}
			<p class="line-clamp-2 max-w-[56ch] text-sm text-ink-soft/90">{f.description}</p>
		{/if}
		<p class="text-sm text-ink-soft/85">
			{f.kind === 'universe' ? 'Universe, ' : ''}{f.films}
			{f.films === 1 ? 'film' : 'films'}{#if f.entries > f.films}, {f.entries - f.films} more entries{/if}
		</p>
		{#if featured && f.posters.length}
			<ul class="mt-2 hidden gap-2.5 md:flex" aria-hidden="true">
				{#each f.posters as p (p.posterUrl)}
					<li class="w-[4.75rem]">
						<Poster film={p} decorative sizes="76px" class="rounded-sm" />
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</a>

<style>
	.scrim {
		background: linear-gradient(to top, rgb(9 9 11 / 0.92) 4%, rgb(9 9 11 / 0.35) 50%, transparent);
	}
</style>
