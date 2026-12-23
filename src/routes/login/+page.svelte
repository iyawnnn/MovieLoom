<script lang="ts">
	import { authClient } from '#lib/auth-client.ts';
	import Button from '#lib/components/Button.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const labels = { google: 'Google', github: 'GitHub' } as const;
	let busy = $state<string | null>(null);
	let failed = $state(false);

	async function signIn(provider: 'google' | 'github') {
		busy = provider;
		failed = false;
		const { error } = await authClient.signIn.social({ provider, callbackURL: data.next });
		// On success the browser is already navigating to the provider.
		if (error) {
			failed = true;
			busy = null;
		}
	}
</script>

<svelte:head>
	<title>Sign in · MovieLoom</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page-x mx-auto grid max-w-md gap-6 py-16">
	<h1 class="title-display text-4xl">Sign in to MovieLoom</h1>
	<p class="text-ink-muted">
		Keep a watchlist, mark films as watched, rate and favorite them, and get picks based on your
		taste. Browsing needs no account.
	</p>

	{#if data.providers.length}
		<div class="grid gap-3">
			{#each data.providers as p (p)}
				<Button variant="primary" disabled={busy !== null} onclick={() => signIn(p)} class="w-full">
					{busy === p ? 'Redirecting…' : `Continue with ${labels[p]}`}
				</Button>
			{/each}
		</div>
		<p role="alert" class="text-sm text-danger empty:hidden">
			{failed ? 'Sign-in could not start. Try again in a moment.' : ''}
		</p>
		<p class="text-sm text-ink-muted">
			We sign you in through Google or GitHub, so MovieLoom never sees or stores a password. We keep
			your name, email and profile picture from that account, plus the films you save. You can
			export or delete everything from your account page.
		</p>
	{:else}
		<div class="rounded-md border border-line-strong bg-surface p-4" role="status">
			<p class="font-semibold">Sign-in is not set up yet.</p>
			<p class="mt-1 text-sm text-ink-muted">
				No sign-in provider is configured for this site. You can still browse every film and series.
			</p>
		</div>
		<Button href="/browse">Browse films</Button>
	{/if}
</div>
