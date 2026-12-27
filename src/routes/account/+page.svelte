<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { authClient } from '#lib/auth-client.ts';
	import { attempt, authMessage, checkNewPassword, PASSWORD_MIN } from '#lib/auth-form.ts';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import GoogleButton from '#lib/components/GoogleButton.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { loginHref, postLibrary } from '#lib/library-client.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const names: Record<string, string> = { google: 'Google', credential: 'Email and password' };
	const byEmail = $derived(data.providers.includes('email'));
	const hasPassword = $derived(data.connected.includes('credential'));
	const canAddGoogle = $derived(
		data.providers.includes('google') && !data.connected.includes('google')
	);

	let pwForm: HTMLFormElement | undefined = $state();
	let current = $state('');
	let fresh = $state('');
	let pwErrors = $state({ current: '', fresh: '' });
	let pwBusy = $state(false);
	let pwFailure = $state('');
	let pwDone = $state('');

	async function changePassword(e: SubmitEvent) {
		e.preventDefault();
		if (pwBusy) return;
		pwFailure = pwDone = '';
		pwErrors = {
			current: current ? '' : 'Enter your current password.',
			fresh: checkNewPassword(fresh)
		};
		if (pwErrors.current || pwErrors.fresh) {
			pwForm
				?.querySelector<HTMLInputElement>(pwErrors.current ? '[name=current]' : '[name=fresh]')
				?.focus();
			return;
		}
		pwBusy = true;
		const failed = await attempt(
			authClient.changePassword({
				currentPassword: current,
				newPassword: fresh,
				revokeOtherSessions: true
			})
		);
		pwBusy = false;
		if (failed) pwFailure = authMessage(failed);
		else {
			current = fresh = '';
			pwDone = 'Password changed. Your other devices are signed out.';
		}
	}

	/** The first password is set from an emailed link, so an open session alone can never add one. */
	async function addPassword() {
		if (pwBusy) return;
		pwBusy = true;
		pwFailure = pwDone = '';
		const failed = await attempt(
			authClient.requestPasswordReset({ email: data.email, redirectTo: '/reset-password' })
		);
		pwBusy = false;
		if (failed) pwFailure = authMessage(failed);
		else pwDone = `Link sent to ${data.email}. It works for one hour.`;
	}

	async function signInAgain() {
		await attempt(authClient.signOut());
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path is configured
		await goto(loginHref('/account'), { invalidateAll: true });
	}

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
			if (res.status === 403) {
				await invalidateAll(); // this sign-in has become too old: the page now offers a new one
				busy = false;
				return;
			}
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

<div class="page-narrow grid max-w-3xl gap-4 py-8">
	<h1 class="mb-2 text-3xl">Account</h1>

	<section aria-labelledby="sec-signin" class="grid gap-3 rounded-lg bg-ink/6 p-5 md:p-7">
		<h2 id="sec-signin" class="text-xl">Signed in with</h2>
		<p class="text-ink-muted">{data.email}</p>
		<ul class="flex flex-wrap gap-2">
			{#each data.connected as p (p)}
				<li class="rounded-full bg-ink/10 px-3.5 py-1 text-sm font-semibold">{names[p] ?? p}</li>
			{:else}
				<li class="text-sm text-ink-muted">No connected provider found.</li>
			{/each}
		</ul>
		{#if canAddGoogle}
			<Notice text={data.callbackError} />
			<p class="mt-1 text-sm text-ink-muted">Connect Google to sign in either way.</p>
			<div class="max-w-sm">
				<GoogleButton link next="/account" errorPath="/account" />
			</div>
		{/if}
	</section>

	{#if byEmail}
		<section aria-labelledby="sec-password" class="grid gap-4 rounded-lg bg-ink/6 p-5 md:p-7">
			<h2 id="sec-password" class="text-xl">
				{hasPassword ? 'Change password' : 'Add a password'}
			</h2>
			<Notice text={pwFailure} />
			<Notice kind="ok" text={pwDone} />
			{#if hasPassword}
				<form
					bind:this={pwForm}
					method="post"
					novalidate
					onsubmit={changePassword}
					class="grid max-w-sm gap-4"
				>
					<!-- Tells password managers which account this is. -->
					<input type="text" name="username" autocomplete="username" value={data.email} hidden />
					<Field
						label="Current password"
						name="current"
						type="password"
						autocomplete="current-password"
						bind:value={current}
						error={pwErrors.current}
					/>
					<Field
						label="New password"
						name="fresh"
						type="password"
						autocomplete="new-password"
						hint="At least {PASSWORD_MIN} characters. Your other devices are signed out."
						bind:value={fresh}
						error={pwErrors.fresh}
					/>
					<div>
						<Button type="submit" aria-disabled={pwBusy}>
							{pwBusy ? 'Saving' : 'Change password'}
						</Button>
					</div>
				</form>
			{:else}
				<p class="text-ink-muted">
					Sign in with your email as well as Google. We'll email you a link to choose a password,
					and saving it signs you out on every device.
				</p>
				<div>
					<Button aria-disabled={pwBusy} onclick={addPassword}>
						{pwBusy ? 'Sending' : 'Email me a link'}
					</Button>
				</div>
			{/if}
		</section>
	{/if}

	<section aria-labelledby="sec-taste" class="grid gap-3 rounded-lg bg-ink/6 p-5 md:p-7">
		<h2 id="sec-taste" class="text-xl">Recommendations</h2>
		<p class="text-ink-muted">
			The For You row learns from what you save, rate, watch, like and open, and from the themes you
			ask about (never your messages). Resetting forgets that. Your library stays, and films you
			have watched are still left out.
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

	<section aria-labelledby="sec-data" class="grid gap-3 rounded-lg bg-ink/6 p-5 md:p-7">
		<h2 id="sec-data" class="text-xl">Your data</h2>
		<p class="text-ink-muted">
			Download your watchlist, favorites, ratings and watched history as a JSON file. Assistant
			chats are not saved.
		</p>
		<div>
			<Button href="/api/library/export" download="movieloom-library.json">Export my data</Button>
		</div>
	</section>

	<section aria-labelledby="sec-del" class="grid gap-3 rounded-lg bg-ink/6 p-5 md:p-7">
		<h2 id="sec-del" class="text-xl">Delete account</h2>
		<p class="text-ink-muted">
			This permanently deletes your account, library, ratings and watched history. It cannot be
			undone.
		</p>
		{#if data.recent}
			<div class="max-w-xs">
				<Field label="Type DELETE to confirm" bind:value={confirm} autocomplete="off" />
			</div>
			<div>
				<Button disabled={confirm !== 'DELETE' || busy} onclick={remove}>
					{busy ? 'Deleting…' : 'Delete my account'}
				</Button>
			</div>
		{:else}
			<p class="text-ink-muted">Sign in again first, so we know it is you.</p>
			<div><Button onclick={signInAgain}>Sign in again</Button></div>
		{/if}
		<p role="alert" class="text-sm text-danger empty:hidden">{error}</p>
	</section>
</div>
