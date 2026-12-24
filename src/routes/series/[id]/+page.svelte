<script lang="ts">
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import SeriesOrder from '#lib/components/SeriesOrder.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const s = $derived(data.series);
	const allVerified = $derived(s.members.every((m) => m.ordinal !== null));
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

<SeoHead
	title={s.name}
	description={s.members.some((m) => m.ordinal !== null)
		? `Viewing order for ${s.name}. ${allVerified ? 'Every step is source-verified.' : 'Parts of the order are not verified.'}`
		: `Films in ${s.name}, listed by release year. The viewing order is not verified.`}
	url={page.url.origin + '/series/' + encodeURIComponent(s.id)}
	image={s.members.find((m) => m.film.posterUrl)?.film.posterUrl}
/>

<div class="page-x py-10">
	<p class="text-sm text-ink-muted">
		<a href="/series" class="inline-flex min-h-11 items-center underline">All series</a>
	</p>
	<h1 class="title-display text-3xl">{s.name}</h1>
	<p class="mt-2 max-w-prose text-ink-muted">
		{allVerified
			? 'Release order, each step confirmed by a source.'
			: 'Only steps with a source link are numbered.'}
	</p>
	<div class="mt-8 max-w-3xl">
		<SeriesOrder members={s.members} />
	</div>
</div>
