<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { authClient } from '#lib/auth-client.ts';
	import {
		attempt,
		authMessage,
		checkName,
		checkNewPassword,
		PASSWORD_MIN
	} from '#lib/auth-form.ts';
	import { artSrcset } from '#lib/art.ts';
	import Ambient from '#lib/components/Ambient.svelte';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import GoogleButton from '#lib/components/GoogleButton.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { loginHref, postLibrary } from '#lib/library-client.ts';
	import { signOut } from '#lib/sign-out.ts';
	import { onImageError } from '#lib/ui/attach.ts';
	import Icon from '#lib/ui/Icon.svelte';
	import type { IconName } from '#lib/ui/icons.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const name = $derived(data.user?.name ?? '');
	const hasPassword = $derived(data.connected.includes('credential'));
	const hasGoogle = $derived(data.connected.includes('google'));

	let sceneBroken = $state(false);
	let avatarBroken = $state(false);
	const scene = $derived(sceneBroken ? null : data.scene);

	const stats = $derived([
		{ tab: 'watched', label: 'Watched', n: data.counts.watched, icon: 'check' },
		{ tab: 'watchlist', label: 'Watchlist', n: data.counts.watchlist, icon: 'bookmark' },
		{ tab: 'favorites', label: 'Favorites', n: data.counts.favorites, icon: 'heart' }
	] satisfies { tab: string; label: string; n: number; icon: IconName }[]);

	const panels = [
		{ id: 'personal', icon: 'user', label: 'Personal information', note: 'Name and email' },
		{ id: 'security', icon: 'lock', label: 'Login & security', note: 'Password and devices' },
		{ id: 'taste', icon: 'sparkle', label: 'Your recommendations', note: 'What For You learns' },
		{ id: 'privacy', icon: 'shield', label: 'Privacy & data', note: 'Export or delete' }
	] as const satisfies { id: string; icon: IconName; label: string; note: string }[];
	type PanelId = (typeof panels)[number]['id'];

	// One dialog, one panel at a time. ?panel= reopens it after a trip to Google or a new sign-in.
	let open = $state<PanelId | null>(
		panels.find((p) => p.id === page.url.searchParams.get('panel'))?.id ?? null
	);
	const panel = $derived(panels.find((p) => p.id === open));
	/** The sensitive part of a panel, shown only when asked for. */
	let step = $state<'password' | 'reset' | 'delete' | null>(null);
	let dlg: HTMLDialogElement | undefined = $state();
	let pressedOutside = false; // a text selection that ends outside must not close the dialog

	let busy = $state(false);
	let failure = $state('');
	let done = $state('');
	let newName = $state('');
	let current = $state('');
	let fresh = $state('');
	let typed = $state('');
	let errors = $state({ name: '', current: '', fresh: '' });

	function clear() {
		step = null;
		failure = done = current = fresh = typed = '';
		errors = { name: '', current: '', fresh: '' };
	}
	function show(id: PanelId) {
		clear();
		newName = name;
		open = id;
	}
	/** Runs one action. It returns an error message, or nothing when it worked. */
	async function run(action: () => Promise<string | void>, ok = '') {
		if (busy) return;
		busy = true;
		failure = done = '';
		failure = (await action()) ?? '';
		if (!failure) done = ok;
		busy = false;
	}
	const auth = async (call: Parameters<typeof attempt>[0]) => {
		const e = await attempt(call);
		return e ? authMessage(e) : undefined;
	};

	function saveName(e: SubmitEvent) {
		e.preventDefault();
		errors.name = checkName(newName);
		if (errors.name) return dlg?.querySelector<HTMLInputElement>('[name=name]')?.focus();
		return run(async () => {
			const failed = await auth(authClient.updateUser({ name: newName.trim() }));
			if (!failed) await invalidateAll();
			return failed;
		}, 'Name saved.');
	}

	function changePassword(e: SubmitEvent) {
		e.preventDefault();
		errors.current = current ? '' : 'Enter your current password.';
		errors.fresh = checkNewPassword(fresh);
		if (errors.current || errors.fresh)
			return dlg
				?.querySelector<HTMLInputElement>(errors.current ? '[name=current]' : '[name=fresh]')
				?.focus();
		return run(async () => {
			const failed = await auth(
				authClient.changePassword({
					currentPassword: current,
					newPassword: fresh,
					revokeOtherSessions: true
				})
			);
			if (failed) return failed;
			current = fresh = '';
			step = null;
		}, 'Password changed. Your other devices are signed out.');
	}

	/** The first password is set from an emailed link, so an open session alone can never add one. */
	const addPassword = () =>
		run(
			() =>
				auth(authClient.requestPasswordReset({ email: data.email, redirectTo: '/reset-password' })),
			`Link sent to ${data.email}. It works for one hour.`
		);

	const signOutOthers = () =>
		run(() => auth(authClient.revokeOtherSessions()), 'Only this device is signed in now.');

	const leave = (to?: string) =>
		run(async () => ((await signOut(to)) ? undefined : 'Could not sign you out. Try again.'));

	const resetTaste = () =>
		run(async () => {
			try {
				await postLibrary({ action: 'reset-preferences' });
				step = null;
			} catch {
				return 'That did not work. Try again.';
			}
		}, 'Done. For You starts fresh.');

	const remove = () =>
		run(async () => {
			const res = await fetch('/api/account', {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ confirm: typed })
			}).catch(() => null);
			// This sign-in has become too old: the panel now offers a new one.
			if (res?.status === 403) return invalidateAll();
			if (!res?.ok) return 'Your account was not deleted. Try again.';
			await goto('/', { invalidateAll: true }); // eslint-disable-line svelte/no-navigation-without-resolve -- no base path
		});

	const focus = (el: HTMLElement) => el.focus();
</script>

<svelte:head>
	<title>Account · MovieLoom</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<Ambient src={scene?.url} />

<!-- eslint-disable svelte/no-navigation-without-resolve -- fixed internal routes, no base path -->
<div class="page-narrow grid max-w-6xl gap-5 py-5 md:py-7">
	<section class="hero-frame banner" aria-labelledby="who">
		{#if scene}
			<img
				src={scene.url}
				srcset={artSrcset(scene.url, 'backdrop')}
				sizes="(min-width: 72rem) 70rem, 100vw"
				alt=""
				width="1280"
				height="720"
				referrerpolicy="no-referrer"
				{@attach onImageError(() => (sceneBroken = true))}
				class="absolute inset-0 -z-10 size-full object-cover object-[50%_25%]"
			/>
		{:else}
			<!-- No film of theirs to show yet: our own drawing of film on a loom. -->
			<div class="loom absolute inset-0 -z-10" aria-hidden="true"></div>
		{/if}
		<div class="shade absolute inset-0 -z-10"></div>

		<div class="flex flex-wrap items-end gap-x-6 gap-y-4 p-5 md:p-8">
			{#if data.user?.image && !avatarBroken}
				<img
					src={data.user.image}
					alt=""
					width="96"
					height="96"
					referrerpolicy="no-referrer"
					{@attach onImageError(() => (avatarBroken = true))}
					class="size-20 rounded-full object-cover shadow-pop ring-2 ring-ink/80 md:size-24"
				/>
			{:else}
				<span
					aria-hidden="true"
					class="grid size-20 place-items-center rounded-full bg-accent-deep text-3xl font-extrabold text-accent-ink shadow-pop ring-2 ring-ink/80 md:size-24"
				>
					{name.trim().charAt(0).toUpperCase() || '?'}
				</span>
			{/if}
			<div class="grid min-w-0 flex-1 basis-60 gap-1.5">
				<h1 id="who" class="title-display text-3xl [overflow-wrap:anywhere] md:text-4xl">{name}</h1>
				<p class="flex flex-wrap gap-x-5 gap-y-0.5 text-sm text-ink-soft">
					<span class="[overflow-wrap:anywhere]">{data.email}</span>
					<span>Member since {data.since}</span>
				</p>
			</div>
			<Button aria-disabled={busy} onclick={() => leave()} class="backdrop-blur-md">
				<Icon name="sign-out" size={18} /> Sign out
			</Button>
		</div>
		{#if scene}
			<a
				href="/film/{scene.id}"
				class="absolute top-3 right-4 inline-flex min-h-11 max-w-[70%] items-center text-xs font-semibold text-ink-soft no-underline [text-shadow:0_1px_6px_#000] hover:underline md:right-6"
			>
				<span class="truncate">{scene.title}</span>
			</a>
		{/if}
	</section>

	{#if failure && !open}<Notice text={failure} />{/if}

	<ul class="grid grid-cols-3 divide-x divide-ink/10" aria-label="Your library">
		{#each stats as s (s.tab)}
			<li>
				<a
					href="/library?tab={s.tab}"
					class="group flex flex-col items-center gap-x-3 rounded-lg px-2 py-2.5 no-underline transition-colors duration-(--duration-fast) hover:bg-ink/6 sm:flex-row sm:justify-center"
				>
					<span class="text-3xl font-extrabold">{s.n}</span>
					<span
						class="flex items-center gap-1.5 text-sm font-semibold text-ink-muted group-hover:text-ink"
					>
						<span class="hidden text-accent-strong sm:block">
							<Icon name={s.icon} size={16} filled />
						</span>
						{s.label}
					</span>
				</a>
			</li>
		{/each}
	</ul>

	<section aria-label="Account settings">
		<ul class="grid grid-cols-2 gap-3 lg:grid-cols-4">
			{#each panels as p (p.id)}
				<li class="grid grid-cols-1">
					<button type="button" aria-haspopup="dialog" onclick={() => show(p.id)} class="card">
						<span class="chip"><Icon name={p.icon} /></span>
						<span class="grid gap-0.5">
							<span class="text-base leading-snug font-bold">{p.label}</span>
							<span class="hidden text-sm text-ink-muted sm:block">{p.note}</span>
						</span>
					</button>
				</li>
			{/each}
		</ul>
	</section>
</div>

{#snippet row(title: string, note: string)}
	<div class="min-w-0">
		<h3 class="text-base">{title}</h3>
		<p class="text-sm [overflow-wrap:anywhere] text-ink-muted">{note}</p>
	</div>
{/snippet}

{#if panel}
	<!-- Native modal: focus stays inside, Escape closes it, and focus returns to the card. -->
	<dialog
		bind:this={dlg}
		{@attach (el: HTMLDialogElement) => el.showModal()}
		aria-labelledby="panel-title"
		onclose={() => {
			clear();
			open = null;
		}}
		onpointerdown={(e) => (pressedOutside = e.target === dlg)}
		onclick={(e) => {
			if (pressedOutside && e.target === dlg) dlg?.close();
		}}
		class="panel quiet-scroll fixed inset-x-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-xl bg-surface p-0 text-ink shadow-pop backdrop:bg-canvas/75 backdrop:backdrop-blur-md sm:inset-0 sm:m-auto sm:h-fit sm:w-[min(30rem,100vw-2rem)] sm:rounded-xl"
	>
		<div class="grid gap-4 p-5 sm:p-7">
			<div class="flex items-center gap-3">
				<span class="chip"><Icon name={panel.icon} /></span>
				<h2 id="panel-title" class="flex-1 text-xl">{panel.label}</h2>
				<IconButton icon="close" label="Close" onclick={() => dlg?.close()} />
			</div>
			<Notice text={failure} />
			<Notice kind="ok" text={done} />

			{#if open === 'personal'}
				<form method="post" novalidate onsubmit={saveName} class="grid gap-4">
					<Field
						label="Name"
						name="name"
						autocomplete="name"
						maxlength={80}
						bind:value={newName}
						error={errors.name}
					/>
					{@render row('Email', data.email)}
					<div>
						<Button
							type="submit"
							variant="primary"
							aria-disabled={busy}
							disabled={newName.trim() === name}
						>
							{busy ? 'Saving' : 'Save'}
						</Button>
					</div>
				</form>
			{:else if open === 'security'}
				<div class="rows">
					{#if data.providers.includes('email')}
						<div>
							<div class="flex items-center justify-between gap-4">
								{@render row(
									'Password',
									hasPassword
										? 'You can sign in with your email.'
										: 'Not set. We email you a link to choose one.'
								)}
								{#if !hasPassword}
									<Button aria-disabled={busy} onclick={addPassword}>Email me a link</Button>
								{:else if step !== 'password'}
									<Button onclick={() => (step = 'password')}>Change password</Button>
								{/if}
							</div>
							{#if step === 'password'}
								<form method="post" novalidate onsubmit={changePassword} class="mt-4 grid gap-4">
									<!-- Tells password managers which account this is. -->
									<input
										type="text"
										name="username"
										autocomplete="username"
										value={data.email}
										hidden
									/>
									<Field
										label="Current password"
										name="current"
										type="password"
										autocomplete="current-password"
										bind:value={current}
										error={errors.current}
										{@attach focus}
									/>
									<Field
										label="New password"
										name="fresh"
										type="password"
										autocomplete="new-password"
										hint="At least {PASSWORD_MIN} characters. Your other devices are signed out."
										bind:value={fresh}
										error={errors.fresh}
									/>
									<div class="flex gap-2">
										<Button type="submit" variant="primary" aria-disabled={busy}>
											{busy ? 'Saving' : 'Save password'}
										</Button>
										<Button variant="ghost" onclick={clear}>Cancel</Button>
									</div>
								</form>
							{/if}
						</div>
					{/if}
					{#if hasGoogle}
						<div>{@render row('Google', 'Connected')}</div>
					{:else if data.providers.includes('google')}
						<div class="grid gap-3">
							{@render row('Google', 'Not connected')}
							<Notice text={data.callbackError} />
							<GoogleButton
								link
								next="/account?panel=security"
								errorPath="/account?panel=security"
							/>
						</div>
					{/if}
					<div class="flex items-center justify-between gap-4">
						{@render row('Other devices', 'End every session but this one.')}
						<Button aria-disabled={busy} onclick={signOutOthers}>Sign them out</Button>
					</div>
				</div>
			{:else if open === 'taste'}
				<p class="text-ink-muted">
					For You learns from what you save, rate, watch, like and open, and from the themes you ask
					about, never your messages.
				</p>
				{#if step === 'reset'}
					<p {@attach focus} tabindex="-1" class="font-semibold outline-none">
						Forget everything For You has learned? Your library stays, and films you have watched
						are still left out.
					</p>
					<div class="flex gap-2">
						<Button variant="primary" aria-disabled={busy} onclick={resetTaste}>
							{busy ? 'Resetting' : 'Yes, reset'}
						</Button>
						<Button variant="ghost" onclick={clear}>Cancel</Button>
					</div>
				{:else}
					<div>
						<Button
							onclick={() => {
								clear();
								step = 'reset';
							}}
						>
							Reset my recommendations
						</Button>
					</div>
				{/if}
			{:else}
				<div class="rows">
					<div class="flex items-center justify-between gap-4">
						{@render row('Your data', 'Library, ratings and history as a JSON file.')}
						<Button href="/api/library/export" download="movieloom-library.json">Export</Button>
					</div>
					<div class="flex items-center justify-between gap-4">
						{@render row('Privacy policy', 'What we keep, and why.')}
						<Button href="/privacy">Read</Button>
					</div>
					<div class="grid gap-4">
						<div class="flex items-center justify-between gap-4">
							{@render row(
								'Delete account',
								'Erases your library, ratings and history. It cannot be undone.'
							)}
							{#if step !== 'delete'}
								<Button onclick={() => (step = 'delete')} class="text-danger">Delete</Button>
							{/if}
						</div>
						{#if step === 'delete' && data.recent}
							<Field
								label="Type DELETE to confirm"
								bind:value={typed}
								autocomplete="off"
								{@attach focus}
							/>
							<div class="flex gap-2">
								<Button
									class="bg-accent-deep hover:brightness-115"
									disabled={typed !== 'DELETE' || busy}
									onclick={remove}
								>
									{busy ? 'Deleting' : 'Delete my account'}
								</Button>
								<Button variant="ghost" onclick={clear}>Cancel</Button>
							</div>
						{:else if step === 'delete'}
							<p {@attach focus} tabindex="-1" class="font-semibold outline-none">
								Sign in again first, so we know it is you.
							</p>
							<div class="flex gap-2">
								<Button
									variant="primary"
									aria-disabled={busy}
									onclick={() => leave(loginHref('/account', '?panel=privacy'))}
								>
									Sign in again
								</Button>
								<Button variant="ghost" onclick={clear}>Cancel</Button>
							</div>
						{/if}
					</div>
				</div>
			{/if}
		</div>
	</dialog>
{/if}

<style>
	.banner {
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		min-height: clamp(15rem, 38vh, 21rem);
	}
	.banner > div:not(.absolute) {
		width: 100%;
	}
	.loom {
		background: url('/loom.svg') 50% 42% / cover no-repeat;
	}
	/* Quiets the picture and keeps the name readable over any of them. */
	.shade {
		background:
			radial-gradient(22rem 8rem at 100% 0, rgb(9 9 11 / 0.75), transparent),
			linear-gradient(to top, rgb(9 9 11 / 0.94), rgb(9 9 11 / 0.62) 45%, rgb(9 9 11 / 0.2) 85%),
			linear-gradient(to right, rgb(9 9 11 / 0.5), transparent 70%);
	}
	.chip {
		display: grid;
		flex-shrink: 0;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		border-radius: 9999px;
		background: rgb(229 9 20 / 0.16);
		color: var(--color-accent-strong);
		transition:
			background-color var(--duration-base),
			color var(--duration-base);
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
		min-width: 0;
		padding: clamp(0.875rem, 3.5vw, 1.125rem);
		border-radius: var(--radius-lg);
		background: rgb(255 255 255 / 0.055);
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.07);
		text-align: left;
		transition:
			background-color var(--duration-base),
			box-shadow var(--duration-base),
			translate var(--duration-base) var(--ease-projector);
	}
	.card:hover {
		translate: 0 -2px;
		background: rgb(255 255 255 / 0.09);
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.16);
	}
	.card:focus-visible {
		box-shadow: 0 0 0 4px var(--color-canvas);
	}
	.card:hover .chip {
		background: var(--color-accent-deep);
		color: var(--color-accent-ink);
	}
	.rows > div {
		padding-block: 1rem;
		border-top: 1px solid var(--color-line);
	}
	.rows > div:last-child {
		padding-bottom: 0;
	}
	.panel {
		padding-bottom: env(safe-area-inset-bottom);
	}
	.panel[open] {
		animation: panel-in 220ms var(--ease-projector);
	}
	@keyframes panel-in {
		from {
			opacity: 0;
			transform: translateY(1rem);
		}
	}
</style>
