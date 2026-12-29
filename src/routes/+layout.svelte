<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import SiteHeader from '#lib/components/SiteHeader.svelte';
	import SiteFooter from '#lib/components/SiteFooter.svelte';
	import BackToTop from '#lib/components/BackToTop.svelte';
	import AccountMenu from '#lib/components/AccountMenu.svelte';
	import { loginHref } from '#lib/library-client.ts';
	import { syncChatSession } from '#lib/chat-session.ts';
	import { forAccount, viewer } from '#lib/library-state.svelte.ts';
	import QuickSheet from '#lib/components/QuickSheet.svelte';
	import Toaster from '#lib/components/Toaster.svelte';
	import { loadRecent } from '#lib/recent-searches.ts';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	// Sign-in pages bring their own frame: no site navigation, or footer.
	const bare = $derived(page.route.id?.startsWith('/(auth)') ?? false);

	// A chat kept for one account (or for nobody) is dropped as soon as the tab belongs to another.
	$effect.pre(() => forAccount(data.chatOwner));
	$effect(() => {
		syncChatSession(data.chatOwner);
		viewer.signedIn = !!data.user;
		loadRecent(data.chatOwner); // drops a list that is not theirs
	});
</script>

{#snippet account()}
	{#if data.user}<AccountMenu user={data.user} />{/if}
{/snippet}

<svelte:head>
	<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
	<meta name="theme-color" content="#09090b" />
	{#if data.tmdb}<link rel="preconnect" href="https://image.tmdb.org" />{/if}
</svelte:head>

<a
	href="#main"
	class="sr-only z-50 rounded-md bg-accent-deep px-4 py-3 font-semibold text-accent-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
>
	Skip to content
</a>

{#if bare}
	{@render children()}
{:else}
	<div class="flex min-h-dvh flex-col pb-(--nav-h)">
		<SiteHeader
			currentPath={page.url.pathname}
			signInHref={loginHref(page.url.pathname, page.url.search)}
			account={data.user ? account : undefined}
		/>
		<!-- Below lg the page ends with room for Back to top; the Ask page has none and fills the window exactly. -->
		<main
			id="main"
			tabindex="-1"
			class="flex-1 outline-none {page.url.pathname === '/ask' ? '' : 'max-lg:pb-7'}"
		>
			{@render children()}
		</main>
		<SiteFooter />
	</div>
	<BackToTop />
	<QuickSheet />
	<Toaster />
{/if}
