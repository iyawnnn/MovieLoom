<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import type { QuickView as QuickViewData } from '../server/catalog/quick';
	import type { FilmState } from '../library-client';
	import { loginHref } from '../library-client';
	import { genreLabel } from '../genres';
	import { closeQuickView, quickView } from '../quickview.svelte.ts';
	import Icon from '../ui/Icon.svelte';
	import { onImageError } from '../ui/attach.ts';
	import { artSize, artSrcset } from '../art.ts';
	import Poster from './Poster.svelte';
	import TitleArt from './TitleArt.svelte';
	import ExternalRating from './ExternalRating.svelte';
	import Button from './Button.svelte';
	import FilmActions from './FilmActions.svelte';
	import IconButton from './IconButton.svelte';
	import Skeleton from './Skeleton.svelte';
	import TrailerEmbed from './TrailerEmbed.svelte';

	// The film page in small, as one dialog for the whole site: its still, title artwork and facts on top, what helps decide
	// below. Opened with openQuickView(id); data is fetched only once it is open.
	type Payload = { film: QuickViewData; state: FilmState | null; signedIn: boolean };
	type Status = 'loading' | 'ready' | 'missing' | 'error';

	let dlg = $state<HTMLDialogElement>();
	let status = $state<Status>('loading');
	let payload = $state<Payload | null>(null);
	let attempt = $state(0);
	let trailer = $state<{ videoId: string; status: 'official' | 'filmmaker' } | null>(null);
	let trailerState = $state<'idle' | 'loading' | 'none' | 'error'>('idle');
	let backdropBroken = $state(false);
	const uid = $props.id();

	const open = $derived(quickView.filmId !== null);

	$effect(() => {
		const id = quickView.filmId;
		void attempt;
		if (!id) return;
		const ctrl = new AbortController();
		status = 'loading';
		payload = null;
		trailer = null;
		trailerState = 'idle';
		backdropBroken = false;
		fetch(`/api/film/${encodeURIComponent(id)}/quick`, { signal: ctrl.signal })
			.then(async (r) => {
				if (r.status === 404) return (status = 'missing');
				if (!r.ok) return (status = 'error');
				payload = (await r.json()) as Payload;
				status = 'ready';
				if (quickView.trailer) void loadTrailer();
			})
			.catch((e) => {
				if ((e as Error)?.name !== 'AbortError') status = 'error';
			});
		return () => ctrl.abort();
	});

	// Open the native modal dialog (focus trap, Escape, inert page behind); app.css locks page scroll while a dialog is open.
	$effect(() => {
		if (!dlg || dlg.open) return;
		dlg.showModal();
	});

	async function loadTrailer() {
		const id = quickView.filmId;
		if (!id || trailerState === 'loading') return;
		trailerState = 'loading';
		try {
			const r = await fetch(`/api/film/${encodeURIComponent(id)}/trailer`);
			if (r.status === 404) return (trailerState = 'none');
			if (!r.ok) return (trailerState = 'error');
			trailer = (await r.json()) as { videoId: string; status: 'official' | 'filmmaker' };
			trailerState = 'idle';
		} catch {
			trailerState = 'error';
		}
	}

	/** Close and hand focus back to whatever opened the quick view. */
	async function dismiss() {
		const opener = quickView.opener;
		closeQuickView();
		await tick();
		// Marking a film watched can remove the very card that opened this: the page content takes focus then.
		(opener?.isConnected ? opener : document.querySelector<HTMLElement>('main'))?.focus();
	}
	// Following "Full details" (or any link) leaves the page: just close, the new page owns focus.
	afterNavigate(({ type }) => {
		if (type !== 'enter' && quickView.filmId) closeQuickView();
	});

	const film = $derived(payload?.film);
	const still = $derived(film?.backdropUrl && !backdropBroken ? film.backdropUrl : null);
	const runtime = $derived.by(() => {
		if (!film?.runtime) return null;
		const h = Math.floor(film.runtime / 60);
		const m = film.runtime % 60;
		return [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ');
	});
	const genres = $derived(film?.genres.slice(0, 3).map(genreLabel).join(', ') ?? '');
	let portraitBroken = $state<Record<string, boolean>>({});
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- ids are dynamic -->
{#snippet trailerButton()}
	{#if film?.hasTrailer || trailerState === 'error'}
		<Button
			variant="primary"
			size="lg"
			onclick={loadTrailer}
			disabled={trailerState === 'loading' || trailerState === 'none'}
		>
			<Icon name="play" size={18} filled />
			{trailerState === 'loading' ? 'Loading trailer…' : 'Watch trailer'}
		</Button>
	{/if}
	<Button
		href="/film/{film?.id}"
		size="lg"
		variant={film?.hasTrailer ? 'secondary' : 'primary'}
		class={film?.hasTrailer ? 'backdrop-blur-md' : ''}
	>
		Full details
	</Button>
{/snippet}

{#if open}
	<!-- Clicking the dimmed backdrop (the dialog element itself) closes it; Escape is handled natively. The dialog is the one
	     thing that scrolls. -->
	<dialog
		bind:this={dlg}
		aria-labelledby="{uid}-h"
		onclose={dismiss}
		onclick={(e) => {
			if (e.target === dlg) dlg?.close();
		}}
		class="qv quiet-scroll fixed inset-x-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none overflow-x-hidden overflow-y-auto overscroll-contain rounded-t-xl bg-surface p-0 text-ink shadow-pop backdrop:bg-canvas/80 backdrop:backdrop-blur-md md:inset-0 md:m-auto md:h-fit md:max-h-[min(94dvh,60rem)] md:w-[min(66rem,100vw-4rem)] md:rounded-xl"
	>
		<div class="relative isolate" aria-busy={status === 'loading'}>
			<!-- Stays in reach while the sheet scrolls; takes no room of its own. -->
			<div class="pointer-events-none sticky top-3 z-20 -mb-11 flex justify-end px-3">
				<IconButton
					icon="close"
					label="Close quick view"
					class="pointer-events-auto bg-canvas/60 hover:bg-raised"
					onclick={() => dlg?.close()}
				/>
			</div>

			{#if status === 'loading'}
				<h2 id="{uid}-h" class="sr-only">Loading film</h2>
				<div class="projector-light h-[clamp(16rem,52dvh,32rem)] bg-raised/40"></div>
				<div class="grid gap-3 px-5 pb-10 md:px-10" role="status">
					<span class="sr-only">Loading film details</span>
					<Skeleton shape="line" class="h-9 w-1/2" />
					<Skeleton shape="line" class="w-1/3" />
					<Skeleton shape="line" class="mt-4" />
					<Skeleton shape="line" class="w-4/5" />
				</div>
			{:else if status === 'missing'}
				<div class="grid gap-4 px-5 py-10 md:px-10">
					<h2 id="{uid}-h" class="text-xl">This film is not available</h2>
					<p class="text-sm text-ink-muted">It may have been removed from the catalog.</p>
					<div><Button onclick={() => dlg?.close()}>Close</Button></div>
				</div>
			{:else if status === 'error' || !film || !payload}
				<div class="grid gap-4 px-5 py-10 md:px-10">
					<h2 id="{uid}-h" class="text-xl">Could not load this film</h2>
					<p class="text-sm text-ink-muted" role="alert">
						Something went wrong on our side, or you are offline.
					</p>
					<div class="flex flex-wrap gap-2">
						<Button variant="primary" onclick={() => attempt++}>Try again</Button>
						<Button onclick={() => dlg?.close()}>Close</Button>
					</div>
				</div>
			{:else}
				{#if trailer}
					<div class="bg-black pt-14 md:pt-0">
						<TrailerEmbed
							videoId={trailer.videoId}
							title={film.title}
							official={trailer.status === 'official'}
							autoplay
							bare
						/>
					</div>
				{/if}
				<div class={['relative', { stage: !trailer && still }]}>
					{#if !trailer && still}
						<div class="still absolute inset-x-0 top-0 -z-10" aria-hidden="true">
							<img
								src={still}
								srcset={artSrcset(still, 'backdrop')}
								sizes="(min-width: 66rem) 66rem, (min-width: 48rem) 100vw, 160vw"
								alt=""
								width="1280"
								height="720"
								decoding="async"
								referrerpolicy="no-referrer"
								{@attach onImageError(() => (backdropBroken = true))}
								class="size-full object-cover object-[50%_20%]"
							/>
							<div class="shade absolute inset-0"></div>
						</div>
					{/if}

					<div
						class="flex items-end gap-7 px-5 md:px-10 {trailer
							? 'pt-7'
							: still
								? ''
								: 'pt-16 md:pt-12'}"
					>
						{#if !trailer && !still}
							<!-- No still: the poster is the picture. With one, it would only repeat it. -->
							<div class="hidden w-44 shrink-0 sm:block">
								<Poster {film} decorative sizes="11rem" class="shadow-pop" />
							</div>
						{/if}
						<div class="grid min-w-0 gap-4">
							{#key film.id}
								<h2 id="{uid}-h">
									{#if trailer}
										<span class="text-2xl [overflow-wrap:anywhere]">{film.title}</span>
									{:else}
										<TitleArt title={film.title} logoUrl={film.logoUrl} />
									{/if}
								</h2>
							{/key}
							<div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-semibold">
								{#if film.year}<span>{film.year}</span>{/if}
								{#if runtime}<span>{runtime}</span>{/if}
								{#if genres}<span>{genres}</span>{/if}
								<ExternalRating rating={film.rating} certification={film.certification} compact />
							</div>
						</div>
					</div>
				</div>

				<div
					class="grid gap-x-12 gap-y-7 px-5 pt-5 pb-8 md:grid-cols-[minmax(0,1fr)_15rem] md:px-10 md:pb-10"
				>
					<div class="grid min-w-0 content-start gap-5">
						{#if payload.signedIn && payload.state}
							{#key film.id}
								<FilmActions filmId={film.id} signedIn initial={payload.state}>
									{#snippet lead()}{#if !trailer}{@render trailerButton()}{:else}<Button
												href="/film/{film?.id}"
												size="lg"
											>
												Full details
											</Button>{/if}{/snippet}
								</FilmActions>
							{/key}
						{:else}
							<div class="flex flex-wrap items-center gap-2.5">
								{#if trailer}
									<Button href="/film/{film.id}" size="lg">Full details</Button>
								{:else}{@render trailerButton()}{/if}
							</div>
						{/if}
						<p role="status" class="text-sm text-ink-muted empty:hidden">
							{#if trailerState === 'none'}No official trailer is on file for this film.{:else if trailerState === 'error'}The
								trailer could not be loaded. Try again in a moment.{/if}
						</p>

						{#if quickView.reason}
							<p class="text-sm font-semibold text-ink-soft">{quickView.reason}</p>
						{/if}

						{#if film.synopsis}
							<div>
								<p class="max-w-[62ch] text-base leading-relaxed text-ink-soft">
									{film.synopsis.text}
								</p>
								{#if film.synopsis.source !== 'catalog'}
									<p class="mt-1.5 text-xs text-ink-muted">
										Synopsis from
										<a
											href={film.synopsis.url ?? 'https://www.themoviedb.org'}
											rel="noopener noreferrer"
											class="underline hover:text-ink"
										>
											{film.synopsis.source === 'tmdb' ? 'TMDB' : 'Wikipedia'}
										</a>{film.synopsis.source === 'wikipedia'
											? ` (${film.synopsis.license ?? 'CC BY-SA 4.0'})`
											: ''}
									</p>
								{/if}
							</div>
						{:else}
							<p class="text-sm text-ink-muted">No synopsis is on file for this film yet.</p>
						{/if}

						{#if !payload.signedIn}
							<p class="text-sm text-ink-muted">
								<a
									href={loginHref(page.url.pathname, page.url.search)}
									class="font-semibold text-ink underline"
								>
									Sign in
								</a>
								to keep a watchlist, mark films as watched and rate them.
							</p>
						{/if}
					</div>

					{#if film.directors.length || film.cast.length}
						<dl class="grid content-start gap-5 text-sm">
							{#if film.directors.length}
								<div>
									<dt class="text-ink-muted">Directed by</dt>
									<dd class="mt-0.5 font-semibold">{film.directors.slice(0, 3).join(', ')}</dd>
								</div>
							{/if}
							{#if film.cast.length}
								<div>
									<dt class="text-ink-muted">Starring</dt>
									<dd class="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-1">
										{#each film.cast.slice(0, 4) as p (p.name)}
											<span class="flex min-w-0 items-center gap-3">
												<span
													class="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-ink/10 font-semibold text-ink-muted"
													aria-hidden="true"
												>
													{#if p.photoUrl && !portraitBroken[p.photoUrl]}
														<img
															src={artSize(p.photoUrl, 185)}
															alt=""
															width="40"
															height="60"
															loading="lazy"
															decoding="async"
															referrerpolicy="no-referrer"
															{@attach onImageError(() => (portraitBroken[p.photoUrl!] = true))}
															class="size-full object-cover object-[50%_20%]"
														/>
													{:else}{p.name.charAt(0)}{/if}
												</span>
												<span class="min-w-0 leading-snug font-semibold">{p.name}</span>
											</span>
										{/each}
									</dd>
								</div>
							{/if}
						</dl>
					{/if}
				</div>
			{/if}
		</div>
	</dialog>
{/if}

<style>
	/* The still fills the top of the panel and dissolves into it; the title stands on its lower edge. */
	.stage {
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		min-height: clamp(17rem, 50dvh, 31rem);
	}
	.still {
		height: calc(100% + 3rem);
	}
	.shade {
		background:
			linear-gradient(to top, var(--color-surface) 4%, rgb(19 19 22 / 0.72) 26%, transparent 66%),
			linear-gradient(to right, rgb(19 19 22 / 0.6), transparent 60%);
	}
	/* Open: the sheet slides up on a phone, the panel rises a little on a larger screen. One orchestrated entrance, no exit. */
	.qv[open] {
		animation: qv-in 260ms var(--ease-projector);
	}
	.qv[open]::backdrop {
		animation: qv-fade 260ms ease-out;
	}
	@keyframes qv-in {
		from {
			opacity: 0;
			transform: translateY(1.5rem) scale(0.985);
		}
	}
	@keyframes qv-fade {
		from {
			opacity: 0;
		}
	}
	.qv {
		padding-bottom: env(safe-area-inset-bottom);
	}
</style>
