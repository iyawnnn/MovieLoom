<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/components/Button.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import MissingScene from '#lib/components/MissingScene.svelte';
	import SeoHead from '#lib/components/SeoHead.svelte';

	const notFound = $derived(page.status === 404);
</script>

<SeoHead
	title={notFound ? 'Page not found' : 'Something went wrong'}
	description="MovieLoom"
	url={page.url.origin + page.url.pathname}
/>
{#if notFound}
	<div
		class="page-x grid min-h-[70svh] content-center justify-items-center gap-3 py-10 text-center"
	>
		<div class="mb-4 w-full max-w-[36rem]"><MissingScene /></div>
		<h1 class="text-3xl">This scene is missing.</h1>
		<p class="max-w-[44ch] text-ink-muted">
			The page may have moved, or the address has a typo in it.
		</p>
		<div class="mt-3 flex flex-wrap justify-center gap-2.5">
			<Button href="/" variant="primary">Back to home</Button>
			<Button href="/discover">Discover</Button>
		</div>
	</div>
{:else}
	<div class="page-x py-16">
		<h1 class="sr-only">Something went wrong</h1>
		<ErrorState
			title="Something went wrong"
			description="The problem is on our side. Try again in a moment."
		>
			{#snippet actions()}
				<Button href="/" variant="primary">Back to home</Button>
				<Button href="/search">Search</Button>
			{/snippet}
		</ErrorState>
	</div>
{/if}
