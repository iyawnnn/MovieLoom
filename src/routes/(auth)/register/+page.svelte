<script lang="ts">
	import { authClient } from '#lib/auth-client.ts';
	import {
		attempt,
		authMessage,
		checkEmail,
		checkName,
		checkNewPassword,
		PASSWORD_MIN,
		withNext
	} from '#lib/auth-form.ts';
	import CheckEmail from '#lib/components/CheckEmail.svelte';
	import Field from '#lib/components/Field.svelte';
	import GoogleButton from '#lib/components/GoogleButton.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import SubmitButton from '#lib/components/SubmitButton.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const google = $derived(data.providers.includes('google'));
	const byEmail = $derived(data.providers.includes('email'));
	const callbackURL = $derived(withNext('/verify-email', data.next));

	let form: HTMLFormElement | undefined = $state();
	let name = $state('');
	let email = $state('');
	let password = $state('');
	let errors = $state({ name: '', email: '', password: '' });
	let failure = $state('');
	let busy = $state(false);
	let sent = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		failure = '';
		errors = {
			name: checkName(name),
			email: checkEmail(email),
			password: checkNewPassword(password)
		};
		const first = (['name', 'email', 'password'] as const).find((k) => errors[k]);
		if (first) {
			form?.querySelector<HTMLInputElement>(`[name=${first}]`)?.focus();
			return;
		}
		busy = true;
		const error = await attempt(
			authClient.signUp.email({ name: name.trim(), email: email.trim(), password, callbackURL })
		);
		busy = false;
		if (error) failure = authMessage(error);
		else {
			sent = true;
			password = '';
		}
	}
</script>

<svelte:head>
	<title>Create an account · MovieLoom</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
{#if sent}
	<CheckEmail
		resend={() => attempt(authClient.sendVerificationEmail({ email: email.trim(), callbackURL }))}
		restart={() => (sent = false)}
	>
		We sent a link to <strong class="font-semibold break-words text-ink">{email.trim()}</strong>.
		Open it within an hour to finish.
	</CheckEmail>
{:else}
	<div class="grid gap-(--gap-block)">
		<h1 class="text-3xl">Create your account</h1>

		{#if byEmail}
			<form
				bind:this={form}
				method="post"
				novalidate
				onsubmit={submit}
				class="grid gap-(--gap-field)"
			>
				<Notice text={failure} />
				<Field
					label="Name"
					name="name"
					autocomplete="name"
					placeholder="Enter your name"
					maxlength={80}
					bind:value={name}
					error={errors.name}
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
				<Field
					label="Password"
					name="password"
					type="password"
					autocomplete="new-password"
					placeholder="Create a password"
					hint="At least {PASSWORD_MIN} characters."
					bind:value={password}
					error={errors.password}
				/>
				<div class="mt-1 grid">
					<SubmitButton label="Create account" busyLabel="Creating account" {busy} />
				</div>
			</form>
		{/if}

		{#if google}
			{#if byEmail}
				<div class="or">or</div>
			{/if}
			<GoogleButton next={data.next} errorPath={withNext('/login', data.next)} />
		{/if}
		<div class="grid gap-1">
			{#if google || byEmail}
				<p class="text-center text-sm text-ink-muted">
					By creating an account you agree to the <a href="/terms" class="text-ink-soft underline">
						terms
					</a>
					and
					<a href="/privacy" class="text-ink-soft underline">privacy policy</a>.
				</p>
			{:else}
				<p role="status" class="text-ink-muted">Accounts are not set up yet.</p>
			{/if}

			<p class="text-center text-sm text-ink-muted">
				Already have an account?
				<a
					href={withNext('/login', data.next)}
					class="inline-flex min-h-(--tap) items-center px-1 font-semibold text-ink"
				>
					Sign in
				</a>
			</p>
		</div>
	</div>
{/if}
