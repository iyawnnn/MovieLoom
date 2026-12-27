<script lang="ts">
	import { afterNavigate, goto, replaceState } from '$app/navigation';
	import { authClient } from '#lib/auth-client.ts';
	import { attempt, authMessage, checkNewPassword, PASSWORD_MIN } from '#lib/auth-form.ts';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import SubmitButton from '#lib/components/SubmitButton.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// Kept here only: the address is cleaned at once, so the token stays out of history and screenshots.
	// svelte-ignore state_referenced_locally
	const token = data.token;
	afterNavigate(() => {
		if (token) void replaceState('/reset-password', {}); // eslint-disable-line svelte/no-navigation-without-resolve -- no base path
	});

	let form: HTMLFormElement | undefined = $state();
	let password = $state('');
	let invalid = $state('');
	let failure = $state('');
	let expired = $state(!token);
	let busy = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (busy || !token) return;
		failure = '';
		invalid = checkNewPassword(password);
		if (invalid) {
			form?.querySelector<HTMLInputElement>('[name=password]')?.focus();
			return;
		}
		busy = true;
		const error = await attempt(authClient.resetPassword({ newPassword: password, token }));
		if (!error) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path is configured
			await goto('/login?reset=1', { invalidateAll: true });
			return;
		}
		busy = false;
		if (error.code === 'INVALID_TOKEN') expired = true;
		else failure = authMessage(error);
	}
</script>

<svelte:head>
	<title>Choose a new password · MovieLoom</title>
</svelte:head>

{#if expired}
	<div class="grid justify-items-start gap-6">
		<div class="grid gap-2" role="alert">
			<h1 class="text-3xl">This link has expired</h1>
			<p class="text-ink-muted">Links work once, for one hour.</p>
		</div>
		<Button variant="primary" size="lg" href="/forgot-password">Get a new link</Button>
	</div>
{:else}
	<div class="grid gap-(--gap-block)">
		<h1 class="text-3xl">Choose a new password</h1>
		<form
			bind:this={form}
			method="post"
			novalidate
			onsubmit={submit}
			class="grid gap-(--gap-field)"
		>
			<Notice text={failure} />
			<Field
				label="New password"
				name="password"
				type="password"
				autocomplete="new-password"
				placeholder="Create a password"
				hint="At least {PASSWORD_MIN} characters. You'll be signed out on every device."
				bind:value={password}
				error={invalid}
			/>
			<div class="mt-1 grid">
				<SubmitButton label="Save password" busyLabel="Saving" {busy} />
			</div>
		</form>
	</div>
{/if}
