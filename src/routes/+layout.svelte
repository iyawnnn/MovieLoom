<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import { page } from '$app/state';
	import SiteHeader from '#lib/components/SiteHeader.svelte';
	import SiteFooter from '#lib/components/SiteFooter.svelte';
	import AccountMenu from '#lib/components/AccountMenu.svelte';
	import { loginHref } from '#lib/library-client.ts';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
</script>

{#snippet account()}
	{#if data.user}<AccountMenu user={data.user} />{/if}
{/snippet}

<svelte:head>
	<link rel="icon" href={favicon} />
	<meta name="theme-color" content="#14110d" />
</svelte:head>

<a
	href="#main"
	class="sr-only z-50 rounded-md bg-amber px-4 py-3 font-semibold text-amber-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
>
	Skip to content
</a>

<div class="flex min-h-dvh flex-col pb-14 md:pb-0">
	<SiteHeader
		currentPath={page.url.pathname}
		query={page.url.searchParams.get('q') ?? ''}
		signInHref={loginHref(page.url.pathname, page.url.search)}
		account={data.user ? account : undefined}
	/>
	<main id="main" tabindex="-1" class="flex-1 outline-none">
		{@render children()}
	</main>
	<SiteFooter />
</div>
