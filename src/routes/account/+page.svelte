<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import { postLibrary } from '#lib/library-client.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const names: Record<string, string> = { google: 'Google' };

	let confirm = $state('');
	let busy = $state(false);
	let error = $state('');

	let resetState = $state<'idle' | 'busy' | 'done' | 'failed'>('idle');
	async function resetTaste() {
		resetState = 'busy';
		try {
			await postLibrary({ action: 'reset-preferences' });
			resetState = 'done';
		} catch {
			resetState = 'failed';
		}
	}

	async function remove() {
		busy = true;
		error = '';
		try {
			const res = await fetch('/api/account', {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ confirm })
			});
			if (!res.ok) throw new Error();
			await invalidateAll();
			await goto('/'); // eslint-disable-line svelte/no-navigation-without-resolve -- no base path
		} catch {
			error = 'Your account was not deleted. Check the confirmation word and try again.';
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Account · MovieLoom</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page-x mx-auto grid max-w-2xl gap-8 py-8">
	<h1 class="text-2xl font-extrabold">Account</h1>

	<section aria-labelledby="sec-signin" class="grid gap-2">
		<h2 id="sec-signin" class="text-xl">Signed in with</h2>
		<p class="text-ink-muted">{data.email}</p>
		<ul class="flex flex-wrap gap-2">
			{#each data.connected as p (p)}
				<li class="rounded-md bg-surface px-3 py-1 text-sm">{names[p] ?? p}</li>
			{:else}
				<li class="text-sm text-ink-muted">No connected provider found.</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="sec-taste" class="grid gap-3">
		<h2 id="sec-taste" class="text-xl">Recommendations</h2>
		<p class="text-ink-muted">
			The For You row learns from what you save, rate, mark watched, like and open, and from the
			themes you ask the assistant about (never your messages). Resetting forgets all of that and
			starts again from popular films. Your library and watched films stay as they are, and watched
			films are still left out of recommendations.
		</p>
		<div class="flex flex-wrap items-center gap-3">
			<Button disabled={resetState === 'busy'} onclick={resetTaste}>
				Reset my recommendations
			</Button>
			<p role="status" class="text-sm text-ink-muted">
				{#if resetState === 'done'}Done. For You starts fresh.{:else if resetState === 'failed'}That
					did not work. Try again.{/if}
			</p>
		</div>
	</section>

	<section aria-labelledby="sec-data" class="grid gap-3">
		<h2 id="sec-data" class="text-xl">Your data</h2>
		<p class="text-ink-muted">
			Download your watchlist, favorites, ratings and watched history as a JSON file. Assistant
			chats are no longer saved: they live in your browser tab and disappear when you close it.
		</p>
		<div>
			<Button href="/api/library/export" download="movieloom-library.json">Export my data</Button>
		</div>
	</section>

	<section aria-labelledby="sec-del" class="grid gap-3 rounded-md border border-danger/60 p-4">
		<h2 id="sec-del" class="text-xl">Delete account</h2>
		<p class="text-ink-muted">
			This permanently deletes your account, library, ratings and watched history. It cannot be
			undone.
		</p>
		<label for="confirm" class="text-sm font-semibold">Type DELETE to confirm</label>
		<input
			id="confirm"
			bind:value={confirm}
			autocomplete="off"
			class="h-11 max-w-xs rounded-md border border-line-strong bg-surface px-3 text-ink"
		/>
		<div>
			<Button disabled={confirm !== 'DELETE' || busy} onclick={remove}>
				{busy ? 'Deleting…' : 'Delete my account'}
			</Button>
		</div>
		<p role="alert" class="text-sm text-danger empty:hidden">{error}</p>
	</section>
</div>
