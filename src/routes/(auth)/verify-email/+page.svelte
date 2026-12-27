<script lang="ts">
	import { authClient } from '#lib/auth-client.ts';
	import { attempt, authMessage, checkEmail, withNext } from '#lib/auth-form.ts';
	import Button from '#lib/components/Button.svelte';
	import CheckEmail from '#lib/components/CheckEmail.svelte';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import SubmitButton from '#lib/components/SubmitButton.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let form: HTMLFormElement | undefined = $state();
	let email = $state('');
	let invalid = $state('');
	let failure = $state('');
	let busy = $state(false);
	let sent = $state(false);

	const send = () =>
		attempt(
			authClient.sendVerificationEmail({
				email: email.trim(),
				callbackURL: withNext('/verify-email?ok=1', data.next)
			})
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
	<title>Confirm your email · MovieLoom</title>
</svelte:head>

{#if data.state === 'done'}
	<div class="grid justify-items-start gap-6">
		<span class="grid size-14 place-items-center rounded-full bg-accent-deep text-accent-ink">
			<Icon name="check" size={26} />
		</span>
		<div class="grid gap-2">
			<h1 class="text-3xl">Email confirmed</h1>
			<p class="text-ink-muted">Your account is ready. Sign in to start your library.</p>
		</div>
		<Button variant="primary" size="lg" href={withNext('/login', data.next)}>Sign in</Button>
	</div>
{:else if sent}
	<CheckEmail resend={send} restart={() => (sent = false)}>
		If <strong class="font-semibold break-words text-ink">{email.trim()}</strong> still needs confirming,
		a new link is on its way. It works for one hour.
	</CheckEmail>
{:else}
	<div class="grid gap-6">
		<div class="grid gap-2">
			<h1 class="text-3xl">
				{data.state === 'failed' ? 'This link has expired' : 'Confirm your email'}
			</h1>
			<p class="text-ink-muted">Enter your email and we'll send a new link.</p>
		</div>
		<form bind:this={form} method="post" novalidate onsubmit={submit} class="grid gap-4">
			<Notice text={failure} />
			<Field
				label="Email"
				name="email"
				type="email"
				autocomplete="username"
				bind:value={email}
				error={invalid}
			/>
			<div class="mt-1 grid">
				<SubmitButton label="Send a new link" busyLabel="Sending" {busy} />
			</div>
		</form>
	</div>
{/if}
