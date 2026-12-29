<script lang="ts">
	import type { FilmSummary, LookupChoice, LookupReply } from '../types';
	import Button from './Button.svelte';
	import FilmCard from './FilmCard.svelte';

	let { title }: { title: string } = $props();

	let busy = $state(false);
	let found = $state<FilmSummary[]>([]);
	let choices = $state<LookupChoice[]>([]);
	let message = $state('');

	const DENIED: Record<string, string> = {
		recent_miss:
			'Already looked for today, with no result. Check the spelling or try the original title.',
		user_limit: 'You have used today’s lookups. They reset at 8:00 am Philippine time.',
		ip_limit: 'Visitor lookups are used up for today. Sign in for more, or try again tomorrow.',
		site_limit: 'Lookups are paused until tomorrow to stay within free provider limits.',
		disabled: 'Looking up new titles is switched off right now.'
	};

	async function lookup(id?: string) {
		busy = true;
		message = '';
		try {
			const res = await fetch('/api/lookup', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ title, id })
			});
			if (!res.ok) throw new Error(String(res.status));
			const r = (await res.json()) as LookupReply;
			choices = r.status === 'choose' ? r.choices : [];
			if (r.status === 'imported' && r.films.length) found = r.films;
			else if (r.status === 'denied')
				message = DENIED[r.reason] ?? 'Lookup is unavailable right now.';
			else if (r.status === 'error') message = 'Wikidata did not answer. Try again in a moment.';
			else if (r.status !== 'choose') message = 'Wikidata has no movie or TV show by that name.';
		} catch {
			message = 'Could not reach MovieLoom. Check your connection and try again.';
		}
		busy = false;
	}
</script>

<div class="mx-auto max-w-[36rem] text-center">
	{#if found.length}
		<p class="text-ink-muted" role="status">Added from Wikidata.</p>
		<ul class="mt-4 flex flex-wrap justify-center gap-4 text-left">
			{#each found as film (film.id)}<li class="w-40"><FilmCard {film} /></li>{/each}
		</ul>
	{:else if choices.length}
		<p class="text-ink-muted" role="status">Which one did you mean?</p>
		<ul class="mt-4 grid justify-items-center gap-2">
			{#each choices as c (c.id)}
				<li>
					<Button class="py-2" onclick={() => lookup(c.id)} disabled={busy}>
						<span>{c.title}{c.about ? `, ${c.about}` : ''}</span>
					</Button>
				</li>
			{/each}
		</ul>
		<p class="mt-3 text-sm text-ink-muted" role="status">{busy ? 'Adding it…' : message}</p>
	{:else}
		<p class="text-sm text-ink-muted">
			Missing altogether? We can look it up on Wikidata and add it. It takes a few seconds.
		</p>
		<Button class="mt-3" onclick={() => lookup()} disabled={busy}>
			{busy ? 'Looking it up…' : 'Look it up'}
		</Button>
		<p class="mt-3 text-sm text-ink-muted" role="status">{message}</p>
	{/if}
</div>
