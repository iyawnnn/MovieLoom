<script lang="ts">
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; slugs are dynamic -->
<SeoHead
	title="Franchises and universes"
	description="Viewing orders for film franchises and universes, with sources and the date each was last checked."
	url={page.url.origin + '/franchises'}
/>

<div class="page-x py-10">
	<h1 class="title-display text-3xl">Franchises and universes</h1>
	<p class="mt-2 max-w-prose text-ink-muted">
		Release order, story order where a source states one, and what each continuity means.
	</p>
	<div class="mt-8">
		{#if data.failed}
			<ErrorState title="Franchises could not be loaded" description="Try again in a moment." />
		{:else if data.franchises.length === 0}
			<EmptyState
				title="No franchises yet"
				description="They appear once the franchise data is loaded."
			/>
		{:else}
			<ul class="grid gap-x-8 md:grid-cols-2">
				{#each data.franchises as f (f.slug)}
					<li class="border-b border-line">
						<a
							href="/franchises/{f.slug}"
							class="block min-h-11 rounded-md px-1 py-4 no-underline hover:bg-raised"
						>
							<span class="flex items-baseline justify-between gap-4">
								<span class="title-display text-xl">{f.name}</span>
								<span class="shrink-0 text-sm text-ink-muted">{f.films} films</span>
							</span>
							<span class="mt-1 block text-sm text-ink-muted">{f.description}</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>
