<script lang="ts">
	import type { FranchiseCard } from '#lib/server/franchise/queries.ts';
	import ArtBackdrop from './ArtBackdrop.svelte';

	// One collection as a banner: artwork behind, name and count in front, a short fan of posters at the side.
	let { franchise: f, featured = false }: { franchise: FranchiseCard; featured?: boolean } =
		$props();
	const universe = $derived(f.kind === 'universe');
	// The fan is decoration: a poster that does not load just drops out, no placeholder.
	let gone = $state<Record<string, boolean>>({});
	const fan = $derived(f.posters.filter((p) => !gone[p.posterUrl]).slice(0, featured ? 4 : 3));
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; slugs are dynamic -->
<a
	href="/franchises/{f.slug}"
	class="group relative isolate flex overflow-hidden rounded-xl border bg-surface no-underline focus-visible:outline-offset-4 {universe
		? 'border-accent-deep'
		: 'border-line hover:border-line-strong'} {featured ? 'min-h-72 md:min-h-96' : 'min-h-64'}"
>
	<div class="absolute inset-0 -z-10 transition-transform duration-500 group-hover:scale-[1.03]">
		<ArtBackdrop src={f.backdropUrl} seed={f.slug} />
	</div>
	<div class="card-scrim absolute inset-0 -z-10"></div>

	{#if fan.length}
		<ul
			class="absolute top-4 right-4 hidden -space-x-5 sm:flex {featured ? 'sm:-space-x-6' : ''}"
			aria-hidden="true"
		>
			{#each fan as p, i (p.posterUrl)}
				<li
					class="aspect-[2/3] w-14 rotate-[var(--tilt)] overflow-hidden rounded-md border border-line bg-raised shadow-lift {featured
						? 'sm:w-20'
						: ''}"
					style="--tilt: {(i - 1) * 3}deg; z-index: {10 - i}"
				>
					<img
						src={p.posterUrl}
						alt=""
						width="80"
						height="120"
						loading="lazy"
						decoding="async"
						onerror={() => (gone[p.posterUrl] = true)}
						class="size-full object-cover"
					/>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="mt-auto grid gap-2 p-5 md:p-6">
		<p
			class="w-fit rounded-full px-2.5 py-0.5 text-xs font-bold {universe
				? 'bg-accent-deep text-accent-ink'
				: 'border border-line-strong bg-canvas/70 text-ink'}"
		>
			{universe ? 'Universe' : 'Franchise'}
		</p>
		<h2
			class="font-bold tracking-tight [overflow-wrap:anywhere] {featured
				? 'text-[clamp(1.75rem,1.2rem+2.4vw,3rem)] leading-none'
				: 'text-xl'}"
		>
			{f.name}
		</h2>
		<p class="line-clamp-2 max-w-[60ch] text-sm text-ink/85 {featured ? 'md:text-base' : ''}">
			{f.description}
		</p>
		<p class="text-sm font-semibold text-ink">
			{f.films}
			{f.films === 1 ? 'film' : 'films'}{#if f.entries > f.films}, {f.entries - f.films} more entries{/if}
		</p>
	</div>
</a>

<style>
	.card-scrim {
		background: linear-gradient(
			to top,
			rgb(10 10 10 / 0.95) 8%,
			rgb(10 10 10 / 0.55) 55%,
			rgb(10 10 10 / 0.25)
		);
	}
</style>
