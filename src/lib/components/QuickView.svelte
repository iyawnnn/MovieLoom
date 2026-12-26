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
	import { artSrcset } from '../art.ts';
	import Poster from './Poster.svelte';
	import ExternalRating from './ExternalRating.svelte';
	import Button from './Button.svelte';
	import FilmActions from './FilmActions.svelte';
	import IconButton from './IconButton.svelte';
	import Skeleton from './Skeleton.svelte';
	import TrailerEmbed from './TrailerEmbed.svelte';

	// One cinematic dialog for the whole site. Opened with openQuickView(id); data is fetched only once it is open.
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
		if (opener?.isConnected) opener.focus();
	}
	// Following "Full details" (or any link) leaves the page: just close, the new page owns focus.
	afterNavigate(({ type }) => {
		if (type !== 'enter' && quickView.filmId) closeQuickView();
	});

	const film = $derived(payload?.film);
	const facts = $derived(
		film
			? [
					film.year ? String(film.year) : null,
					film.runtime ? `${film.runtime} min` : null,
					film.genres.slice(0, 3).map(genreLabel).join(', ') || null
				].filter((x): x is string => !!x)
			: []
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- ids are dynamic -->
{#if open}
	<!-- Clicking the dimmed backdrop (the dialog element itself) closes it; Escape is handled natively. -->
	<dialog
		bind:this={dlg}
		aria-labelledby="{uid}-h"
		onclose={dismiss}
		onclick={(e) => {
			if (e.target === dlg) dlg?.close();
		}}
		class="qv fixed inset-x-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-xl bg-surface p-0 text-ink shadow-pop backdrop:bg-canvas/80 backdrop:backdrop-blur-md md:inset-0 md:m-auto md:h-fit md:max-h-[min(92dvh,58rem)] md:max-w-[60rem] md:rounded-xl"
	>
		<div class="relative" aria-busy={status === 'loading'}>
			<div class="absolute top-3 right-3 z-10">
				<IconButton icon="close" label="Close quick view" onclick={() => dlg?.close()} />
			</div>

			{#if trailer && film}
				<div class="bg-black">
					<TrailerEmbed
						videoId={trailer.videoId}
						title={film.title}
						official={trailer.status === 'official'}
						autoplay
					/>
				</div>
			{:else}
				<div
					class="projector-light relative overflow-hidden bg-raised {film && !film.backdropUrl
						? 'h-28'
						: 'aspect-[16/9] md:aspect-[2.1/1]'}"
				>
					{#if film?.backdropUrl && !backdropBroken}
						<img
							src={film.backdropUrl}
							srcset={artSrcset(film.backdropUrl, 'backdrop')}
							sizes="(min-width: 60rem) 60rem, 100vw"
							alt=""
							width="1280"
							height="720"
							decoding="async"
							referrerpolicy="no-referrer"
							{@attach onImageError(() => (backdropBroken = true))}
							class="size-full object-cover object-[50%_25%]"
						/>
					{/if}
					<div
						class="absolute inset-0 bg-linear-to-t from-surface via-surface/25 to-transparent"
					></div>
				</div>
			{/if}

			<div
				class="grid gap-6 px-5 pb-7 md:px-8 {status === 'ready'
					? 'md:grid-cols-[11.5rem_minmax(0,1fr)]'
					: ''} {trailer ? 'pt-6' : 'relative -mt-14 md:-mt-32'}"
			>
				{#if status === 'ready' && film}
					<div class="hidden md:block">
						<Poster {film} decorative sizes="184px" class="shadow-pop" />
					</div>
				{/if}
				<div
					class="grid min-w-0 content-start gap-4 {trailer || status !== 'ready' ? '' : 'md:pt-10'}"
				>
					{#if status === 'loading'}
						<h2 id="{uid}-h" class="sr-only">Loading film</h2>
						<div class="grid gap-3" role="status">
							<span class="sr-only">Loading film details</span>
							<Skeleton shape="line" class="h-7 w-2/3" />
							<Skeleton shape="line" class="w-1/3" />
							<Skeleton shape="line" />
							<Skeleton shape="line" />
							<Skeleton shape="line" class="w-4/5" />
						</div>
					{:else if status === 'missing'}
						<h2 id="{uid}-h" class="text-xl">This film is not available</h2>
						<p class="text-sm text-ink-muted">It may have been removed from the catalog.</p>
						<div><Button onclick={() => dlg?.close()}>Close</Button></div>
					{:else if status === 'error' || !film || !payload}
						<h2 id="{uid}-h" class="text-xl">Could not load this film</h2>
						<p class="text-sm text-ink-muted" role="alert">
							Something went wrong on our side, or you are offline.
						</p>
						<div class="flex flex-wrap gap-2">
							<Button variant="primary" onclick={() => attempt++}>Try again</Button>
							<Button onclick={() => dlg?.close()}>Close</Button>
						</div>
					{:else}
						<div class="grid gap-1">
							<h2 id="{uid}-h" class="text-3xl leading-tight [overflow-wrap:anywhere]">
								{film.title}
							</h2>
							{#if film.titleOriginal}
								<p class="text-sm text-ink-muted">{film.titleOriginal}</p>
							{/if}
							{#if facts.length}
								<ul
									class="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm font-semibold text-ink-soft"
								>
									{#each facts as fact (fact)}<li>{fact}</li>{/each}
								</ul>
							{/if}
							<ExternalRating rating={film.rating} certification={film.certification} />
						</div>

						<div class="flex flex-wrap items-center gap-2 pt-1">
							{#if !trailer}
								<Button
									variant="primary"
									onclick={loadTrailer}
									disabled={trailerState === 'loading' || trailerState === 'none'}
								>
									<Icon name="play" size={16} filled />
									{trailerState === 'loading' ? 'Finding trailer…' : 'Watch trailer'}
								</Button>
							{/if}
							<Button href="/film/{film.id}">Full details</Button>
						</div>
						<p role="status" class="text-sm text-ink-muted empty:hidden">
							{#if trailerState === 'none'}No official trailer is on file for this film.{/if}
							{#if trailerState === 'error'}The trailer could not be loaded. Try again in a moment.{/if}
						</p>

						{#if quickView.reason}
							<p class="rounded-md bg-ink/6 px-3.5 py-2.5 text-sm text-ink-soft">
								<span class="font-bold text-ink">Why this was picked:</span>
								{quickView.reason}
							</p>
						{/if}

						{#if film.synopsis}
							<div class="grid gap-1.5">
								<p class="max-w-[62ch] text-base leading-relaxed text-ink-soft">
									{film.synopsis.text}
								</p>
								{#if film.synopsis.source === 'tmdb'}
									<p class="text-xs text-ink-muted">
										From
										<a
											href="https://www.themoviedb.org"
											rel="noopener noreferrer"
											class="inline-flex min-h-11 items-center underline hover:text-ink"
										>
											TMDB
										</a>.
									</p>
								{:else if film.synopsis.source === 'wikipedia' && film.synopsis.url}
									<p class="text-xs text-ink-muted">
										From
										<a
											href={film.synopsis.url}
											rel="noopener noreferrer"
											class="inline-flex min-h-11 items-center underline hover:text-ink"
										>
											Wikipedia
										</a>
										({film.synopsis.license ?? 'CC BY-SA 4.0'}).
									</p>
								{/if}
							</div>
						{:else}
							<p class="text-sm text-ink-muted">No synopsis is on file for this film yet.</p>
						{/if}

						{#if film.directors.length || film.cast.length}
							<dl class="grid gap-1.5 text-sm">
								{#if film.directors.length}
									<div class="flex gap-2">
										<dt class="w-24 shrink-0 text-ink-muted">Directed by</dt>
										<dd>{film.directors.slice(0, 3).join(', ')}</dd>
									</div>
								{/if}
								{#if film.cast.length}
									<div class="flex gap-2">
										<dt class="w-24 shrink-0 text-ink-muted">Cast</dt>
										<dd>{film.cast.join(', ')}</dd>
									</div>
								{/if}
							</dl>
						{/if}

						<div class="pt-1">
							{#if payload.signedIn && payload.state}
								{#key film.id}
									<FilmActions filmId={film.id} signedIn initial={payload.state} />
								{/key}
							{:else}
								<p class="text-sm text-ink-muted">
									<a
										href={loginHref(page.url.pathname, page.url.search)}
										class="inline-flex min-h-11 items-center font-semibold text-ink underline"
									>
										Sign in
									</a>
									to add this to your watchlist, favorites or watched list.
								</p>
							{/if}
						</div>
					{/if}
				</div>
			</div>
		</div>
	</dialog>
{/if}

<style>
	/* Open: the sheet slides up on a phone, the panel rises a little on a larger screen. One orchestrated entrance, no exit. */
	.qv[open] {
		animation: qv-in var(--duration-base) var(--ease-projector);
	}
	.qv[open]::backdrop {
		animation: qv-fade var(--duration-base) ease-out;
	}
	@keyframes qv-in {
		from {
			opacity: 0;
			transform: translateY(1.5rem);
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
