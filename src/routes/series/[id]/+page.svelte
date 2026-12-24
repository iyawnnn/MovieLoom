<script lang="ts">
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import SeriesOrder from '#lib/components/SeriesOrder.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const s = $derived(data.series);
	const release = $derived(s.members.map(({ storyOrdinal, storySourceUrl, ...m }) => m));
	const story = $derived(
		s.members
			.flatMap(({ storyOrdinal, storySourceUrl, film }) =>
				storyOrdinal === null ? [] : [{ film, ordinal: storyOrdinal, sourceUrl: storySourceUrl }]
			)
			.sort((a, b) => a.ordinal - b.ordinal)
	);
	const allReleaseVerified = $derived(
		s.complete && release.every((m, index) => m.ordinal === index + 1)
	);
	const storyVerified = $derived(
		s.complete &&
			story.length === s.members.length &&
			story.every((m, index) => m.ordinal === index + 1)
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

<SeoHead
	title={s.name}
	description={s.members.some((m) => m.ordinal !== null)
		? `Viewing order for ${s.name}. ${allReleaseVerified ? 'Every release step is source-verified.' : 'Parts of the release order are not verified.'}`
		: `Films in ${s.name}, listed by release year. The viewing order is not verified.`}
	url={page.url.origin + '/series/' + encodeURIComponent(s.id)}
	image={s.members.find((m) => m.film.posterUrl)?.film.posterUrl}
/>

<div class="page-x py-10">
	<p class="text-sm text-ink-muted">
		<a href="/series" class="inline-flex min-h-11 items-center underline">All series</a>
	</p>
	<h1 class="title-display text-3xl">{s.name}</h1>
	<div class="mt-8 max-w-3xl">
		<h2 class="text-xl">Release order</h2>
		<p class="mt-1 max-w-prose text-ink-muted">
			{allReleaseVerified
				? 'Each release step is confirmed by a source.'
				: 'Only release steps with a source link are numbered.'}
		</p>
		<div class="mt-3"><SeriesOrder members={release} /></div>
		{#if storyVerified}
			<h2 class="mt-10 text-xl">Chronological story order</h2>
			<p class="mt-1 max-w-prose text-ink-muted">Each story step is confirmed by a source.</p>
			<div class="mt-3"><SeriesOrder members={story} sourceLabel="Story source" /></div>
		{/if}
	</div>
</div>
