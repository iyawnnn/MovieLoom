<script lang="ts">
	import { page } from '$app/state';
	import Ambient from '#lib/components/Ambient.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import FranchiseCard from '#lib/components/FranchiseCard.svelte';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const universes = $derived(data.franchises.filter((f) => f.kind === 'universe'));
	const lead = $derived(data.franchises.find((f) => f.backdropUrl)?.backdropUrl);
	const rest = $derived(data.franchises.filter((f) => f.kind !== 'universe'));
</script>

<SeoHead
	title="Franchises and universes"
	description="Viewing orders for film franchises and universes, with sources and the date each was last checked."
	url={page.url.origin + '/franchises'}
/>

<Ambient src={lead} />

<div class="page-x py-6 md:py-8">
	<h1 class="text-3xl">Franchises and universes</h1>
	<p class="mt-1 text-sm text-ink-muted">
		Viewing orders with their sources. Order comes from release dates, or from a sourced story
		position where one exists.
	</p>
	{#if data.failed}
		<div class="mt-6">
			<ErrorState title="Franchises could not be loaded" description="Try again in a moment." />
		</div>
	{:else if data.franchises.length === 0}
		<div class="mt-6">
			<EmptyState
				title="No franchises yet"
				description="They appear once the franchise data is loaded."
			/>
		</div>
	{:else}
		<div class="mt-6 grid gap-4 {universes.length > 1 ? 'md:grid-cols-2' : ''}">
			{#each universes as f (f.slug)}
				<FranchiseCard franchise={f} featured />
			{/each}
		</div>
		<ul class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
			{#each rest as f (f.slug)}
				<li class="grid"><FranchiseCard franchise={f} /></li>
			{/each}
		</ul>
	{/if}
</div>
