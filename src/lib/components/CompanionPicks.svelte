<script lang="ts" module>
	// What the viewer did to each pick here, by account, so it still shows after a visit to the film page. Written in the
	// browser only. The film page remains the place for ratings and favourites.
	interface Mark {
		saved: boolean;
		watched: boolean;
		eventId: number | null;
	}
	const marks = $state<Record<string, Mark>>({});
</script>

<script lang="ts">
	import { page } from '$app/state';
	import type { CompanionPick } from '../../routes/api/companion/types';
	import { loginHref, postLibrary } from '../library-client';
	import Icon from '../ui/Icon.svelte';
	import { genreLabel } from '../genres';
	import { viewerReason } from '../reason';
	import ExternalRating from './ExternalRating.svelte';
	import Poster from './Poster.svelte';

	let { picks }: { picks: CompanionPick[] } = $props();

	let busy = $state<string | null>(null);
	let problem = $state<{ id: string; text: string; login?: boolean } | null>(null);
	const key = (id: string) => `${page.data.chatOwner} ${id}`;
	const mark = (id: string): Mark =>
		marks[key(id)] ?? { saved: false, watched: false, eventId: null };

	// Signing in leaves the page, which would drop the conversation: say so inline instead of navigating.
	const needLogin = (id: string) =>
		(problem = { id, text: 'Sign in to keep a library.', login: true });

	async function act(id: string, body: Record<string, unknown>, next: Mark) {
		if (!page.data.user) return needLogin(id);
		busy = id;
		problem = null;
		try {
			const res = await postLibrary({ ...body, filmId: id });
			marks[key(id)] = {
				...next,
				eventId: typeof res.eventId === 'number' ? res.eventId : next.eventId
			};
		} catch (e) {
			problem = { id, text: e instanceof Error ? e.message : 'That did not save. Try again.' };
		} finally {
			busy = null;
		}
	}
	const save = (id: string) => {
		const m = mark(id);
		return act(id, { action: 'watchlist', on: !m.saved }, { ...m, saved: !m.saved });
	};
	const watched = (id: string) => {
		const m = mark(id);
		if (m.watched && m.eventId !== null)
			return act(
				id,
				{ action: 'undo-watched', eventId: m.eventId, restoreWatchlist: false },
				{ saved: false, watched: false, eventId: null }
			);
		if (m.watched) return;
		return act(id, { action: 'watched' }, { saved: false, watched: true, eventId: null });
	};

	const rows = $derived(picks.map((p) => ({ p, m: mark(p.film.id) })));
	const runtime = (min?: number | null) =>
		min
			? min >= 60
				? `${Math.floor(min / 60)}h ${min % 60 ? `${min % 60}m` : ''}`.trim()
				: `${min}m`
			: '';
	const facts = (p: CompanionPick) =>
		[p.film.year, runtime(p.runtime), p.film.genres.slice(0, 3).map(genreLabel).join(', ')]
			.filter((x) => x != null && x !== '')
			.join(' · ');

	// One clear action (View details) and two icon buttons: three wide pills made each card two rows tall on a phone.
	const primary =
		'inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink-soft px-5 text-sm font-semibold text-canvas no-underline transition-colors duration-(--duration-fast) hover:bg-ink';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- film routes are plain paths like the rest of the shell -->
<ul class="mt-4 grid gap-3">
	{#each rows as { p, m } (p.film.id)}
		<li
			class="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 rounded-lg bg-ink/6 p-3 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-x-5 sm:p-4"
		>
			<!-- The title beside it is the same link: once is enough for the keyboard and assistive tech. -->
			<a
				href="/film/{p.film.id}"
				class="block self-start rounded-md"
				tabindex="-1"
				aria-hidden="true"
			>
				<Poster film={p.film} sizes="8.5rem" />
			</a>
			<div class="grid min-w-0 content-start gap-1.5">
				<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
					<a
						id="pick-{p.film.id}"
						href="/film/{p.film.id}"
						class="text-lg leading-tight font-bold [overflow-wrap:anywhere] text-ink hover:underline"
					>
						{p.film.title}
					</a>
				</div>
				<p class="text-sm text-ink-muted">
					{facts(p) || 'Year unknown'}{#if p.film.titleOriginal}<span class="block">
							Original title: {p.film.titleOriginal}
						</span>{/if}
				</p>
				<ExternalRating rating={p.film.rating} certification={p.film.certification} />
				{#if p.overview}<p class="max-w-[60ch] text-[0.95rem] leading-snug text-ink">
						{p.overview}
					</p>{/if}
				{#if viewerReason(p.reason)}<p class="max-w-[60ch] text-sm leading-snug text-ink-muted">
						{viewerReason(p.reason)}
					</p>{/if}
				<div class="mt-1.5 flex flex-wrap items-center gap-2">
					<a href="/film/{p.film.id}" class={primary} aria-label="View details: {p.film.title}">
						View details
					</a>
					<button
						type="button"
						class="toggle size-11"
						data-on={m.saved || undefined}
						aria-label="{m.saved ? 'Saved' : 'Save'}: {p.film.title}"
						title={m.saved ? 'Saved to your watchlist' : 'Save to your watchlist'}
						disabled={busy === p.film.id}
						onclick={() => save(p.film.id)}
					>
						<Icon name="bookmark" size={19} filled={m.saved} />
					</button>
					<button
						type="button"
						class="toggle size-11"
						data-on={m.watched || undefined}
						aria-label="{m.watched ? 'Watched' : 'Mark watched'}: {p.film.title}"
						title={m.watched ? 'Watched' : 'Mark as watched'}
						disabled={busy === p.film.id}
						onclick={() => watched(p.film.id)}
					>
						<Icon name="check" size={19} filled={m.watched} />
					</button>
				</div>
				{#if problem?.id === p.film.id}
					<p role="alert" class="text-sm text-danger">
						{problem.text}
						{#if problem.login}<a
								href={loginHref(page.url.pathname, page.url.search)}
								class="font-semibold text-ink underline"
							>
								Sign in
							</a>{/if}
					</p>
				{/if}
			</div>
		</li>
	{/each}
</ul>
