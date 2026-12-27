<script lang="ts">
	import { goto } from '$app/navigation';
	import { authClient } from '#lib/auth-client.ts';
	import { attempt, authMessage, checkEmail, withNext } from '#lib/auth-form.ts';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import GoogleButton from '#lib/components/GoogleButton.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import SubmitButton from '#lib/components/SubmitButton.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const google = $derived(data.providers.includes('google'));
	const byEmail = $derived(data.providers.includes('email'));

	let form: HTMLFormElement | undefined = $state();
	let email = $state('');
	let password = $state('');
	let errors = $state({ email: '', password: '' });
	let failure = $state('');
	let unverified = $state(false);
	let resent = $state('');
	let busy = $state(false);
	let tried = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		tried = true;
		failure = resent = '';
		unverified = false;
		errors = { email: checkEmail(email), password: password ? '' : 'Enter your password.' };
		if (errors.email || errors.password) {
			form
				?.querySelector<HTMLInputElement>(errors.email ? '[name=email]' : '[name=password]')
				?.focus();
			return;
		}
		busy = true;
		const error = await attempt(authClient.signIn.email({ email: email.trim(), password }));
		if (error) {
			failure = authMessage(error);
			unverified = error.code === 'EMAIL_NOT_VERIFIED';
			busy = false;
			return;
		}
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path is configured
		await goto(data.next, { invalidateAll: true });
	}

	async function resend() {
		const error = await attempt(
			authClient.sendVerificationEmail({
				email: email.trim(),
				callbackURL: withNext('/verify-email', data.next)
			})
		);
		failure = error ? authMessage(error) : '';
		resent = error ? '' : 'Sent. Open the link in your inbox, then sign in.';
		unverified = !!error;
	}
</script>

<svelte:head>
	<title>Sign in · MovieLoom</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<div class="grid gap-(--gap-block)">
	<h1 class="text-3xl">Sign in</h1>

	{#if byEmail}
		<!-- method=post: if the page's script has not started yet, a password must never end up in the address bar. -->
		<form
			bind:this={form}
			method="post"
			novalidate
			onsubmit={submit}
			class="grid gap-(--gap-field)"
		>
			<Notice text={failure || (tried ? '' : data.callbackError)} />
			{#if unverified}
				<Button onclick={resend}>Send a new link</Button>
			{/if}
			<Notice
				kind="ok"
				text={resent || (data.reset && !tried ? 'Password saved. Sign in with it now.' : '')}
			/>
			<Field
				label="Email address"
				name="email"
				type="email"
				autocomplete="username"
				placeholder="you@example.com"
				bind:value={email}
				error={errors.email}
			/>
			<div class="grid">
				<Field
					label="Password"
					name="password"
					type="password"
					autocomplete="current-password"
					placeholder="Enter your password"
					bind:value={password}
					error={errors.password}
				/>
				<a
					href="/forgot-password"
					class="inline-flex min-h-(--tap) items-center justify-self-end text-sm font-semibold text-ink-soft no-underline hover:underline"
				>
					Forgot password?
				</a>
			</div>
			<SubmitButton label="Sign in" busyLabel="Signing in" {busy} />
		</form>
	{:else}
		<Notice text={data.callbackError} />
	{/if}

	{#if google}
		{#if byEmail}
			<div class="or">or</div>
		{/if}
		<GoogleButton next={data.next} errorPath={withNext('/login', data.next)} />
	{/if}

	{#if google || byEmail}
		<p class="text-center text-sm text-ink-muted">
			New to MovieLoom?
			<a
				href={withNext('/register', data.next)}
				class="inline-flex min-h-(--tap) items-center px-1 font-semibold text-ink"
			>
				Create an account
			</a>
		</p>
	{:else}
		<p role="status" class="text-ink-muted">
			Sign-in is not set up yet. You can still browse every film.
		</p>
		<Button href="/discover">Discover titles</Button>
	{/if}
</div>
