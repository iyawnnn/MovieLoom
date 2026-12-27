<script lang="ts">
	import { plainNote, sourceLabel, storyContinuities, type TimelineEntry } from '../franchise';
	import Icon from '../ui/Icon.svelte';
	import IconButton from './IconButton.svelte';

	// Where a collection's orders come from, one click from the order controls. Every line is the stored data: which sources
	// the entries cite, the continuities, and the notes and doubts kept with single titles.
	let {
		franchise: f
	}: {
		franchise: {
			orderNote: string | null;
			verifiedOn: string | null;
			sources: { id: string; url: string; publisher: string; title: string; accessed: string }[];
			continuities: { key: string; name: string; explanation: string; canon: boolean }[];
			entries: TimelineEntry[];
		};
	} = $props();

	let dlg = $state<HTMLDialogElement>();
	const uid = $props.id();

	const cited = (key: 'releaseSource' | 'storySource') => {
		const ids = new Set(f.entries.map((e) => e[key]));
		return f.sources.filter((s) => ids.has(s.id));
	};
	const placed = $derived(f.entries.filter((e) => e.storyOrder !== null));
	const stories = $derived(storyContinuities(f.entries));
	/** Named only where the collection holds several separate stories. */
	const storyNames = $derived(
		f.continuities.length > 1
			? f.continuities.filter((c) => stories.includes(c.key)).map((c) => c.name)
			: []
	);
	const storyText = $derived.by(() => {
		if (!placed.length) return 'Not offered: none of these sources gives one.';
		if (!stories.length)
			return 'Not offered: the few positions these sources give are the same as release order.';
		const left = f.entries.length - placed.length;
		return `The order events happen in.${storyNames.length ? ` Covers ${storyNames.join(' and ')}.` : ''}${left ? ` ${left} of ${f.entries.length} titles have no sourced place in it, so they get no number.` : ''}`;
	});
	const uncertain = $derived(f.entries.filter((e) => e.confidence === 'uncertain'));
	const notes = $derived(f.entries.filter((e) => e.note && e.confidence !== 'uncertain'));
	const day = (iso: string) =>
		new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- the links are outside addresses -->
{#snippet from(sources: { id: string; title: string }[])}
	{#if sources.length}
		<span class="mt-0.5 block text-xs">
			{sources.length === 1 ? 'Source' : 'Sources'}: {sources
				.map((s) => sourceLabel(s.title))
				.join('; ')}
		</span>
	{/if}
{/snippet}

{#snippet about(list: TimelineEntry[])}
	<ul class="mt-2 grid gap-2">
		{#each list as e (e.position)}
			<li>
				<span class="font-semibold text-ink">{e.title}</span>{#if e.note}<span class="block">
						{plainNote(e.note)}
					</span>{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<button
	type="button"
	aria-haspopup="dialog"
	onclick={() => dlg?.showModal()}
	class="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink/8 pr-4 pl-3 text-sm font-semibold text-ink-soft ring-1 ring-ink/8 transition-colors duration-(--duration-fast) ring-inset hover:bg-ink/14 hover:text-ink"
>
	<Icon name="info" size={18} />
	Viewing order & sources
</button>

<!-- Native modal: focus trap, Escape and focus return come with it; app.css locks page scroll. Clicking the dimmed page closes it. -->
<dialog
	bind:this={dlg}
	aria-labelledby="{uid}-h"
	onclick={(e) => {
		if (e.target === dlg) dlg?.close();
	}}
	class="quiet-scroll fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-xl bg-surface p-0 text-ink shadow-pop backdrop:bg-canvas/80 backdrop:backdrop-blur-md md:inset-0 md:m-auto md:h-fit md:max-h-[min(84dvh,46rem)] md:w-[min(42rem,100vw-4rem)] md:rounded-xl"
>
	<header
		class="sticky top-0 z-10 flex items-center justify-between gap-4 bg-surface/90 py-3 pr-3 pl-5 backdrop-blur-xl md:pl-7"
	>
		<h2 id="{uid}-h" class="text-xl">Viewing order & sources</h2>
		<IconButton icon="close" label="Close" onclick={() => dlg?.close()} />
	</header>
	<div
		class="grid gap-7 px-5 pt-1 pb-[max(1.75rem,env(safe-area-inset-bottom))] text-sm leading-relaxed text-ink-muted md:px-7 [&_h3]:text-base [&_h3]:text-ink"
	>
		<dl class="grid gap-4 sm:grid-cols-2 sm:gap-6">
			<div>
				<dt class="text-base font-bold text-ink">Release order</dt>
				<dd class="mt-1">By the release date on record.{@render from(cited('releaseSource'))}</dd>
			</div>
			<div>
				<dt class="text-base font-bold text-ink">Story order</dt>
				<dd class="mt-1">{storyText}{@render from(cited('storySource'))}</dd>
			</div>
		</dl>

		<section>
			<h3>Sources</h3>
			<ul class="mt-1 grid">
				{#each f.sources as s (s.id)}
					<li class="py-1.5">
						<a
							href={s.url}
							rel="noopener noreferrer"
							class="font-semibold text-ink underline decoration-ink/40 hover:decoration-ink"
						>
							{sourceLabel(s.title)}
						</a>
						<span class="block text-xs">{s.publisher}, read {day(s.accessed)}</span>
					</li>
				{/each}
			</ul>
			{#if f.verifiedOn}<p class="mt-2">Last verified {day(f.verifiedOn)}.</p>{/if}
		</section>

		{#if f.continuities.length}
			<section>
				<h3>{f.continuities.length > 1 ? 'Continuities' : 'Continuity'}</h3>
				<dl class="mt-2 grid gap-2.5">
					{#each f.continuities as c (c.key)}
						<div>
							<dt class="font-semibold text-ink">
								{c.name}{c.canon ? '' : ' (not part of the main canon)'}
							</dt>
							<dd>{plainNote(c.explanation)}</dd>
						</div>
					{/each}
				</dl>
			</section>
		{/if}

		{#if notes.length}
			<section>
				<h3>Notes on single titles</h3>
				{@render about(notes)}
			</section>
		{/if}

		{#if uncertain.length}
			<section class="rounded-lg bg-ink/6 p-4">
				<h3 class="flex items-center gap-2"><Icon name="alert" size={17} />Uncertain entries</h3>
				<p class="mt-1">The sources disagree on these, or leave a detail open.</p>
				{@render about(uncertain)}
			</section>
		{/if}

		{#if f.orderNote}
			<details>
				<summary class="min-h-11 py-2.5 font-semibold text-ink-soft hover:text-ink">
					Full research note
				</summary>
				<p>{plainNote(f.orderNote, f.sources)}</p>
			</details>
		{/if}
	</div>
</dialog>
