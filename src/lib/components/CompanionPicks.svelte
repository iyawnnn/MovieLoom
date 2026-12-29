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
	import { forgetStates } from '../library-state.svelte';
	import Icon from '../ui/Icon.svelte';
	import FilmCard from './FilmCard.svelte';
	import Rail from './Rail.svelte';
	import Skeleton from './Skeleton.svelte';

	let {
		picks,
		title,
		loading = 0
	}: {
		picks: CompanionPick[];
		/** Names the row for assistive tech; the request is already on screen above it. */
		title: string;
		/** Placeholder cards at the end of the row while more films are on their way. */
		loading?: number;
	} = $props();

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
		if (busy) return;
		busy = id;
		problem = null;
		try {
			const res = await postLibrary({ ...body, filmId: id });
			forgetStates();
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
	// Four or five whole cards across a desktop; on smaller screens the next card shows, so the row reads as one that moves.
	const card =
		'w-[42vw] shrink-0 snap-start sm:w-[28vw] lg:w-[calc((100%-2.625rem)/4)] xl:w-[calc((100%-3.5rem)/5)]';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<Rail {title} hideTitle>
	{#each rows as { p, m }, i (p.film.id)}
		<li id="pick-{p.film.id}" class="{card} flex flex-col">
			<FilmCard
				film={p.film}
				wrap
				actions={false}
				defer={i >= 5}
				sizes="(min-width: 1024px) 15rem, 42vw"
			/>
			{#if p.overview}
				<p class="mt-2 line-clamp-3 px-0.5 text-sm leading-snug text-ink-soft/85">{p.overview}</p>
			{/if}
			<div class="mt-auto flex gap-2 px-0.5 pt-3">
				<button
					type="button"
					class="toggle size-11"
					data-on={m.saved || undefined}
					aria-label="{m.saved ? 'Saved' : 'Save'}: {p.film.title}"
					title={m.saved ? 'Saved to your watchlist' : 'Save to your watchlist'}
					aria-disabled={busy === p.film.id}
					onclick={() => save(p.film.id)}
				>
					<Icon name="bookmark" size={18} filled={m.saved} />
				</button>
				<button
					type="button"
					class="toggle size-11"
					data-on={m.watched || undefined}
					aria-label="{m.watched ? 'Watched' : 'Mark watched'}: {p.film.title}"
					title={m.watched ? 'Watched' : 'Mark as watched'}
					aria-disabled={busy === p.film.id}
					onclick={() => watched(p.film.id)}
				>
					<Icon name="check" size={18} filled={m.watched} />
				</button>
			</div>
			{#if problem?.id === p.film.id}
				<p role="alert" class="mt-2 px-0.5 text-sm text-danger">
					{problem.text}
					{#if problem.login}<a
							href={loginHref(page.url.pathname, page.url.search)}
							class="font-semibold text-ink underline"
						>
							Sign in
						</a>{/if}
				</p>
			{/if}
		</li>
	{/each}
	{#each { length: loading }, i (i)}
		<li class={card} aria-hidden="true">
			<Skeleton shape="poster" />
			<Skeleton shape="line" class="mt-3 w-4/5" />
			<Skeleton shape="line" class="mt-2 w-1/2" />
		</li>
	{/each}
</Rail>
