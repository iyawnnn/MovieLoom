<script lang="ts">
	import type { FilmSummary } from '../types';
	import FilmCard from './FilmCard.svelte';

	let { title }: { title: string } = $props();

	type State =
		| { s: 'idle' }
		| { s: 'busy' }
		| { s: 'done'; films: FilmSummary[] }
		| { s: 'none'; message: string };
	let state = $state<State>({ s: 'idle' });

	const DENIED: Record<string, string> = {
		recent_miss:
			'We already looked for that today and found nothing. Check the spelling or try the original title.',
		user_limit: 'You have used today’s lookups. They reset at 8:00 am Philippine time.',
		ip_limit:
			'Lookups for visitors who are not signed in are used up for today. Sign in for more, or try again tomorrow.',
		site_limit:
			'Lookups are paused for today to stay within free provider limits. Try again tomorrow.',
		disabled: 'Looking up new films is switched off right now.'
	};

	async function lookup() {
		state = { s: 'busy' };
		try {
			const res = await fetch('/api/lookup', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ title })
			});
			if (!res.ok) throw new Error(String(res.status));
			const r = (await res.json()) as
				| { status: 'imported'; films: FilmSummary[] }
				| { status: 'miss' | 'error' }
				| { status: 'denied'; reason: string };
			if (r.status === 'imported' && r.films.length) state = { s: 'done', films: r.films };
			else if (r.status === 'denied')
				state = { s: 'none', message: DENIED[r.reason] ?? 'Lookup is unavailable right now.' };
			else if (r.status === 'error')
				state = { s: 'none', message: 'The lookup service did not answer. Try again in a moment.' };
			else state = { s: 'none', message: 'Wikidata has no film by that name.' };
		} catch {
			state = {
				s: 'none',
				message: 'Could not reach MovieLoom. Check your connection and try again.'
			};
		}
	}
</script>

<section aria-labelledby="lookup-h" class="mt-8 rounded-lg border border-line bg-surface p-5">
	<h2 id="lookup-h" class="text-lg">Not finding it?</h2>
	{#if state.s === 'done'}
		<p class="mt-1 text-ink-muted" role="status">
			Added from Wikidata. {state.films.length === 1 ? 'Here it is.' : 'Here they are.'}
		</p>
		<ul class="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
			{#each state.films as film (film.id)}<li><FilmCard {film} /></li>{/each}
		</ul>
	{:else}
		<p class="mt-1 text-ink-muted">
			We can look “{title}” up on Wikidata and add it to the catalog. It takes a few seconds and
			counts toward a small daily limit.
		</p>
		<button
			type="button"
			onclick={lookup}
			disabled={state.s === 'busy'}
			class="mt-3 inline-flex min-h-11 items-center rounded-md bg-accent-deep px-4 font-semibold text-accent-ink disabled:opacity-60"
		>
			{state.s === 'busy' ? 'Looking it up…' : 'Look it up'}
		</button>
		{#if state.s === 'none'}<p class="mt-3 text-ink-muted" role="status">{state.message}</p>{/if}
	{/if}
</section>
