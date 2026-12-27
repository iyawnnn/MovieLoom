<script lang="ts">
	import { afterNavigate, goto, replaceState } from '$app/navigation';
	import { authClient } from '#lib/auth-client.ts';
	import { attempt, authMessage, checkEmail, withNext } from '#lib/auth-form.ts';
	import CheckEmail from '#lib/components/CheckEmail.svelte';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import SubmitButton from '#lib/components/SubmitButton.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// Kept here only: the address is cleaned at once, so the token stays out of history and screenshots.
	// svelte-ignore state_referenced_locally
	const { token, email: address, next } = data;
	afterNavigate(() => {
		if (token) void replaceState('/verify-email', {}); // eslint-disable-line svelte/no-navigation-without-resolve -- no base path
	});

	let form: HTMLFormElement | undefined = $state();
	let confirming = $state(!!token && !!address);
	let expired = $state(!!token && !address);
	let password = $state('');
	let email = $state(address ?? '');
	let invalid = $state('');
	let failure = $state('');
	let mismatch = $state(false);
	let busy = $state(false);
	let sent = $state(false);

	const send = () =>
		attempt(
			authClient.sendVerificationEmail({
				email: email.trim(),
				callbackURL: withNext('/verify-email', next)
			})
		);

	/** Confirms only once the password is known to be this person's: a right one answers "not verified" first. */
	async function confirm() {
		const signIn = () => attempt(authClient.signIn.email({ email: address!, password }));
		let error = await signIn();
		if (error?.code === 'EMAIL_NOT_VERIFIED') {
			error = await attempt(authClient.verifyEmail({ query: { token: token! } }));
			if (error?.code === 'TOKEN_EXPIRED' || error?.code === 'INVALID_TOKEN') {
				confirming = false;
				expired = true;
				return;
			}
			error ??= await signIn();
		}
		if (error) {
			mismatch = error.code === 'INVALID_EMAIL_OR_PASSWORD';
			failure = mismatch
				? 'That is not the password this account was created with.'
				: authMessage(error);
			return;
		}
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path is configured
		await goto(next, { invalidateAll: true });
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		failure = '';
		mismatch = false;
		invalid = confirming ? (password ? '' : 'Enter your password.') : checkEmail(email);
		if (invalid) {
			form?.querySelector<HTMLInputElement>('input:not([type=hidden])')?.focus();
			return;
		}
		busy = true;
		if (confirming) await confirm();
		else {
			const error = await send();
			if (error) failure = authMessage(error);
			else sent = true;
		}
		busy = false;
	}
</script>

<svelte:head>
	<title>Confirm your email · MovieLoom</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
{#if sent}
	<CheckEmail resend={send} restart={() => (sent = false)}>
		If <strong class="font-semibold break-words text-ink">{email.trim()}</strong> still needs confirming,
		a new link is on its way. It works for one hour.
	</CheckEmail>
{:else}
	<div class="grid gap-(--gap-block)">
		<div class="grid gap-2" role={expired ? 'alert' : undefined}>
			<h1 class="text-3xl">{expired ? 'This link has expired' : 'Confirm your email'}</h1>
			<p class="text-ink-muted">
				{#if confirming}
					Enter the password you chose for
					<strong class="font-semibold break-words text-ink">{address}</strong>.
				{:else}
					Enter your email and we'll send a new link.
				{/if}
			</p>
		</div>
		<form
			bind:this={form}
			method="post"
			novalidate
			onsubmit={submit}
			class="grid gap-(--gap-field)"
		>
			<Notice text={failure} />
			{#if confirming}
				<!-- Tells password managers which account this is. -->
				<input type="hidden" name="username" autocomplete="username" value={address} />
				<Field
					label="Password"
					name="password"
					type="password"
					autocomplete="current-password"
					placeholder="Enter your password"
					bind:value={password}
					error={invalid}
				/>
			{:else}
				<Field
					label="Email address"
					name="email"
					type="email"
					autocomplete="username"
					placeholder="you@example.com"
					bind:value={email}
					error={invalid}
				/>
			{/if}
			<div class="mt-1 grid">
				{#if confirming}
					<SubmitButton label="Confirm and sign in" busyLabel="Confirming" {busy} />
				{:else}
					<SubmitButton label="Send a new link" busyLabel="Sending" {busy} />
				{/if}
			</div>
		</form>
		{#if mismatch}
			<a
				href="/forgot-password"
				class="inline-flex min-h-(--tap) w-fit items-center justify-self-center text-sm font-semibold text-ink"
			>
				Choose a new password instead
			</a>
		{/if}
	</div>
{/if}
