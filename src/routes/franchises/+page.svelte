<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import Ambient from '#lib/components/Ambient.svelte';
	import ArtBackdrop from '#lib/components/ArtBackdrop.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import FranchiseCard from '#lib/components/FranchiseCard.svelte';
	import Poster from '#lib/components/Poster.svelte';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const lead = $derived(data.universes.at(0));
	const others = $derived(data.universes.slice(1));

	// The address holds the search, so Back returns to it and it works without JavaScript.
	let text = $state(untrack(() => data.q));
	let timer: ReturnType<typeof setTimeout> | undefined;
	const search = (now = false) => {
		clearTimeout(timer);
		timer = setTimeout(
			() => {
				const q = text.trim();
				if (q === data.q) return;
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path is configured
				void goto(q ? `/franchises?q=${encodeURIComponent(q)}` : '/franchises', {
					replace: true,
					reset: false
				});
			},
			now ? 0 : 260
		);
	};
	const more = $derived(
		`/franchises?${data.q ? `q=${encodeURIComponent(data.q)}&` : ''}page=${data.steps + 1}`
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<SeoHead
	title="Franchises and collections"
	description="Featured franchises and movie collections, in viewing order, with what you have watched."
	url={page.url.origin + '/franchises'}
/>

<Ambient src={lead?.backdropUrl ?? data.collections[0]?.backdropUrl} />

<div class="page-x grid gap-10 pt-6 pb-8 md:pt-8">
	<div class="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
		<h1 class="text-3xl">Franchises and collections</h1>
		<form
			action="/franchises"
			role="search"
			class="relative w-full sm:w-80"
			onsubmit={(e) => {
				e.preventDefault();
				search(true);
			}}
		>
			<label for="collection-q" class="sr-only">Search collections</label>
			<span
				class="pointer-events-none absolute inset-y-0 left-4 grid place-items-center text-ink-muted"
			>
				<Icon name="search" size={18} />
			</span>
			<input
				id="collection-q"
				name="q"
				type="search"
				bind:value={text}
				oninput={() => search()}
				placeholder="Find a collection"
				autocomplete="off"
				maxlength="80"
				class="min-h-12 w-full rounded-full bg-ink/10 pr-4 pl-11 text-base text-ink ring-1 ring-ink/12 ring-inset placeholder:text-ink-muted hover:bg-ink/14"
			/>
		</form>
	</div>

	{#if data.failed}
		<ErrorState title="Franchises could not be loaded" description="Try again in a moment." />
	{:else}
		{#if lead}
			<section aria-label="Featured" class="hero-frame">
				<ArtBackdrop
					src={lead.backdropUrl}
					seed={lead.slug}
					sizes="(min-width: 640px) 92vw, 180vw"
					class="-z-20!"
				/>
				<div class="hero-scrim absolute inset-0 -z-10"></div>
				<div
					class="grid items-end gap-8 px-5 pt-32 pb-7 sm:px-[3.4%] md:min-h-[clamp(24rem,31vw,36rem)] md:pb-10 lg:grid-cols-[minmax(0,1fr)_auto]"
				>
					<div class="grid max-w-[40rem] gap-3">
						<h2 class="text-display leading-[1.02] [overflow-wrap:anywhere]">{lead.name}</h2>
						<p class="line-clamp-3 text-base text-ink-soft/90">{lead.description}</p>
						<p class="text-sm font-semibold">
							{#if lead.progress?.watched}
								{lead.progress.watched} of {lead.progress.total} films watched
							{:else}
								{lead.films} films{lead.entries > lead.films
									? ` and ${lead.entries - lead.films} series, specials and shorts`
									: ''}
							{/if}
						</p>
						<div class="mt-1">
							<Button variant="primary" size="lg" href="/franchises/{lead.slug}">
								Explore the universe
							</Button>
						</div>
					</div>
					{#if lead.posters.length > 2}
						<!-- Its best-known films, fanned like a hand of cards. -->
						<ul class="fan hidden lg:flex" aria-hidden="true">
							{#each lead.posters as p (p.posterUrl)}
								<li class="w-[clamp(8rem,10.5vw,12rem)]">
									<Poster film={p} decorative sizes="12rem" class="shadow-pop" />
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</section>
		{/if}

		{#if others.length}
			<section aria-labelledby="universes-h">
				<h2 id="universes-h" class="mb-4 text-xl">Featured Franchises</h2>
				<ul class="universes grid gap-3.5 sm:grid-cols-2 lg:grid-cols-6">
					{#each others as f (f.slug)}
						<li class="grid">
							<FranchiseCard franchise={f} level="h3" sizes="(min-width: 640px) 46vw, 100vw" />
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<section aria-labelledby="collections-h" aria-live={data.q ? 'polite' : undefined}>
			<h2 id="collections-h" class="mb-4 text-xl">
				{data.q
					? `${data.total} ${data.total === 1 ? 'collection' : 'collections'} for “${data.q}”`
					: 'Movie collections'}
			</h2>
			{#if data.collections.length}
				<ul
					class="grid grid-cols-2 gap-x-3.5 gap-y-7 min-[30rem]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8"
				>
					{#each data.collections as f, i (f.slug)}
						<li class="min-w-0">
							<FranchiseCard
								franchise={f}
								variant="poster"
								level="h3"
								defer={i >= 8}
								sizes="(min-width: 1024px) 15vw, (min-width: 640px) 23vw, 46vw"
							/>
						</li>
					{/each}
				</ul>
				{#if data.total > data.collections.length}
					<div class="mt-10 flex justify-center" data-sveltekit-reset="false">
						<Button href={more} data-sveltekit-replacestate>Show more collections</Button>
					</div>
				{/if}
			{:else if data.q}
				<EmptyState
					title="No collection by that name"
					description="Try one word of the title, or search for the film itself."
				>
					{#snippet actions()}
						<Button variant="primary" href="/search?q={encodeURIComponent(data.q)}">
							Search films
						</Button>
					{/snippet}
				</EmptyState>
			{:else}
				<p class="text-sm text-ink-muted">Collections appear once the film data is loaded.</p>
			{/if}
		</section>
	{/if}
</div>

<style>
	.fan li {
		transform-origin: 50% 110%;
	}
	.fan li + li {
		margin-left: -3.2rem;
	}
	.fan li:nth-child(1) {
		rotate: -7deg;
	}
	.fan li:nth-child(2) {
		rotate: -2.5deg;
	}
	.fan li:nth-child(3) {
		rotate: 2.5deg;
	}
	.fan li:nth-child(4) {
		rotate: 7deg;
	}
	/* Five beside each other leave a hole: two wide, then three. */
	@media (min-width: 64rem) {
		.universes li {
			grid-column: span 2;
		}
		.universes li:nth-child(-n + 2):nth-last-child(n + 4) {
			grid-column: span 3;
		}
	}
</style>
