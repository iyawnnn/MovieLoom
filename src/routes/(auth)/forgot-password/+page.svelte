<script lang="ts">
	import { authClient } from '#lib/auth-client.ts';
	import { attempt, authMessage, checkEmail } from '#lib/auth-form.ts';
	import CheckEmail from '#lib/components/CheckEmail.svelte';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import SubmitButton from '#lib/components/SubmitButton.svelte';

	let form: HTMLFormElement | undefined = $state();
	let email = $state('');
	let invalid = $state('');
	let failure = $state('');
	let busy = $state(false);
	let sent = $state(false);

	const send = () =>
		attempt(
			authClient.requestPasswordReset({ email: email.trim(), redirectTo: '/reset-password' })
		);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		failure = '';
		invalid = checkEmail(email);
		if (invalid) {
			form?.querySelector<HTMLInputElement>('[name=email]')?.focus();
			return;
		}
		busy = true;
		const error = await send();
		busy = false;
		if (error) failure = authMessage(error);
		else sent = true;
	}
</script>

<svelte:head>
	<title>Forgot password · MovieLoom</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
{#if sent}
	<CheckEmail resend={send} restart={() => (sent = false)}>
		If <strong class="font-semibold break-words text-ink">{email.trim()}</strong> has an account, a link
		to choose a new password is on its way. It works for one hour.
	</CheckEmail>
{:else}
	<div class="grid gap-(--gap-block)">
		<div class="grid gap-2">
			<h1 class="text-3xl">Forgot your password?</h1>
			<p class="text-ink-muted">We'll email you a link to choose a new one.</p>
		</div>
		<form
			bind:this={form}
			method="post"
			novalidate
			onsubmit={submit}
			class="grid gap-(--gap-field)"
		>
			<Notice text={failure} />
			<Field
				label="Email address"
				name="email"
				type="email"
				autocomplete="username"
				placeholder="you@example.com"
				bind:value={email}
				error={invalid}
			/>
			<div class="mt-1 grid">
				<SubmitButton label="Email me a link" busyLabel="Sending" {busy} />
			</div>
		</form>
		<a
			href="/login"
			class="inline-flex min-h-(--tap) w-fit items-center justify-self-center text-sm font-semibold text-ink-soft no-underline hover:underline"
		>
			Back to sign in
		</a>
	</div>
{/if}
