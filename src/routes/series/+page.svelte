<script lang="ts">
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

<SeoHead
	title="Series and franchises"
	description="Film series with viewing orders. Numbers appear only where a source confirms them."
	url={page.url.origin + '/series'}
/>

<div class="page-x py-6 md:py-8">
	<h1 class="text-2xl font-extrabold">Series and franchises</h1>
	<p class="mt-1 max-w-prose text-sm text-ink-muted">
		A numbered order is shown only when every step is backed by a source. Otherwise the films are
		listed by year and marked as unverified.
	</p>
	<div class="mt-6">
		{#if data.failed}
			<ErrorState
				title="Series could not be loaded"
				description="Something went wrong on our side. Try again in a moment."
			/>
		{:else if data.series.length === 0}
			<EmptyState
				title="No series yet"
				description="Series appear once the catalog has films linked to a franchise."
			/>
		{:else}
			<ul class="grid gap-x-8 md:grid-cols-2">
				{#each data.series as s (s.id)}
					<li class="border-b border-line">
						<a
							href="/series/{encodeURIComponent(s.id)}"
							class="flex min-h-11 items-baseline justify-between gap-4 rounded-md px-1 py-4 no-underline hover:bg-surface"
						>
							<span class="text-lg font-bold">{s.name}</span>
							<span class="shrink-0 text-sm text-ink-muted">
								{s.count}
								{s.count === 1 ? 'film' : 'films'},
								{s.verified === s.count
									? 'order verified'
									: s.verified
										? 'partly verified'
										: 'order not verified'}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>
