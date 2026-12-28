<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { MediaQuery } from 'svelte/reactivity';
	import { page } from '$app/state';
	import type { CompanionReply, CompanionWhy, HistoryTurn } from '../../routes/api/companion/types';
	import Ambient from './Ambient.svelte';
	import Button from './Button.svelte';
	import CompanionPicks from './CompanionPicks.svelte';
	import { clearChatSession, loadChatSession, saveChatSession } from '../chat-session';
	import { followUp } from '../follow-up';
	import { loginHref } from '../library-client';
	import { SCOPES } from '../media';
	import Dropdown from './Dropdown.svelte';
	import type { MediaKind } from '../types';
	import Icon from '../ui/Icon.svelte';
	import { MAX_COMPANION_PICKS, MAX_SHOWN } from '../../routes/api/companion/types';

	// Same caps as the server (src/lib/server/ai/companion.ts), which cannot be imported into browser code.
	const MAX_USER_BYTES = 500;
	const MAX_HISTORY = 4;
	const enc = new TextEncoder();
	const bytes = (s: string) => enc.encode(s).length;
	function clipBytes(s: string, n: number) {
		let out = s;
		while (bytes(out) > n) out = out.slice(0, -1);
		return out;
	}

	interface Turn {
		role: 'user' | 'assistant';
		text: string;
		/** What was sent, when a button's words are shown instead ("Different picks"). */
		sent?: string;
		/** What was selected when it was asked: Movies or TV Shows. */
		mode?: MediaKind;
		reply?: CompanionReply;
	}

	// `ask` is what is sent: a full request, in words the catalog search understands.
	const MODES = {
		film: {
			label: 'Ask for a movie',
			hint: 'A mood or a movie you loved',
			next: 'Newer, shorter, or another movie',
			starters: [
				{ label: 'Mind-bending movies', ask: 'Mind-bending movies' },
				{ label: 'Underrated thrillers', ask: 'Underrated thrillers' },
				{ label: '90s rom-coms', ask: 'Highly rated romantic comedies from the 90s' },
				{ label: 'Something for tonight', ask: 'Recommend something to watch tonight' }
			]
		},
		show: {
			label: 'Ask for a TV show',
			hint: 'A mood or a show you loved',
			next: 'Shorter, ended, or another show',
			starters: [
				{ label: 'Weekend miniseries', ask: 'Highly rated miniseries' },
				{ label: 'Small-town mysteries', ask: 'Mysteries set in a small town' },
				{ label: 'Workplace comedies', ask: 'Comedies about a workplace' },
				{ label: 'Something for tonight', ask: 'Recommend something to watch tonight' }
			]
		}
	};
	const LIKE = 'Something similar to ';
	const NOTES: Partial<Record<CompanionWhy, string>> = {
		disabled:
			'The assistant is switched off right now. These picks come straight from the catalog.',
		breaker:
			'The assistant is resting until 8:00 am Philippine time. These picks come straight from the catalog.',
		budget:
			'The assistant is done for today and returns at 8:00 am Philippine time. These picks come straight from the catalog.',
		rate: 'The assistant is busy. These picks come straight from the catalog.',
		user_limit:
			'You have used today’s AI turns. They return at 8:00 am Philippine time; until then, picks come straight from the catalog.',
		ip_limit:
			'You have used today’s free AI turns. They return at 8:00 am Philippine time; until then, picks come straight from the catalog.',
		failed: 'The assistant could not answer just now. These picks come straight from the catalog.'
	};

	let turns = $state<Turn[]>([]);
	let mode = $state<MediaKind>('film');
	const ask = $derived(MODES[mode]);
	const KINDS = SCOPES.flatMap((s) =>
		s.scope === 'all' ? [] : [{ value: s.scope, label: s.label }]
	);
	/** Beside the menu a phone has room for two short words. */
	const roomy = new MediaQuery('width >= 40rem', true);
	const nameOf = (m: MediaKind) => SCOPES.find((s) => s.scope === m)!.label;
	/** The mode a question was asked in, when it differs from the question before it. */
	const changedTo = (i: number) => {
		const before = turns.slice(0, i).findLast((t) => t.role === 'user');
		return before && turns[i].mode && before.mode !== turns[i].mode ? turns[i].mode : undefined;
	};
	let text = $state('');
	/** turn: a new answer is on its way. more: the last row is being extended. */
	let pending = $state<'turn' | 'more' | null>(null);
	let error = $state<string | null>(null);
	let retry = $state<(() => void) | null>(null);
	let said = $state('');
	let remaining = $state<number | undefined>();
	let input = $state<HTMLTextAreaElement>();
	let errorBox = $state<HTMLDivElement>();
	let logBox = $state<HTMLDivElement>();
	let refineButton = $state<HTMLButtonElement>();

	const empty = $derived(!turns.length);
	/** The same note is not repeated under every answer. */
	const noteOf = (i: number) => {
		const why = turns[i].reply?.why;
		const before = turns.slice(0, i).findLast((t) => t.reply)?.reply?.why;
		return why && why !== before ? NOTES[why] : undefined;
	};

	// The page takes its light from the first film of the latest answer.
	const lit = $derived(turns.findLast((t) => t.reply?.picks.length)?.reply?.picks[0].film);

	const JSON_HEADERS = { 'content-type': 'application/json' };

	function reset() {
		turns = [];
		error = null;
		said = '';
		text = '';
		remaining = undefined;
		clearChatSession();
		input?.focus();
	}
	// The composer grows with what is typed, up to a few lines.
	function grow() {
		if (!input) return;
		input.style.height = 'auto';
		input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
	}
	$effect(() => {
		void text;
		grow();
	});

	// The conversation lives in this tab only (chat-session.ts): back from a film page, after a refresh, or from
	// another tab, it is still here; closing the tab ends it.
	let restored = false;
	onMount(() => {
		const saved = loadChatSession<Turn>(page.data.chatOwner ?? 'anon');
		if (saved) {
			turns = saved.turns;
			remaining = saved.remaining;
			mode = saved.mode === 'show' ? 'show' : 'film';
			// Left the page before the answer came: offer it again.
			const open = saved.turns.at(-1);
			if (open?.role === 'user')
				fail(
					'That answer was interrupted.',
					() => void send(open.sent ?? open.text, { again: true })
				);
		}
		restored = true;
	});
	$effect(() => {
		const owner = page.data.chatOwner ?? 'anon';
		const snapshot = { owner, mode, turns: $state.snapshot(turns), remaining };
		if (restored && snapshot.turns.length) saveChatSession(snapshot); // New chat clears it itself
	});

	// ---- sending ----------------------------------------------------------------------------------------------------
	const history = (from: Turn[]): HistoryTurn[] =>
		from
			.slice(-MAX_HISTORY)
			.map((t) => ({ role: t.role, content: clipBytes(t.text, MAX_USER_BYTES) }));

	function fail(text: string, again: () => void) {
		error = text;
		retry = again;
	}

	/** One request to the assistant. Everything the answer needs rides along from this tab; the server keeps none of it. */
	async function post(message: string, before: Turn[], kind = mode): Promise<CompanionReply> {
		const lastReply = turns.findLast((turn) => turn.reply)?.reply;
		const body: Record<string, unknown> = {
			message,
			mode: kind,
			history: history(before)
		};
		body.lastYears = (lastReply?.picks ?? [])
			.slice(0, MAX_COMPANION_PICKS)
			.flatMap(({ film }) => (film.year === null ? [] : [film.year]));
		body.shown = [
			...new Set(turns.flatMap((turn) => turn.reply?.picks.map(({ film }) => film.id) ?? []))
		].slice(-MAX_SHOWN);
		if (lastReply?.intent) body.intent = lastReply.intent;
		const res = await fetch('/api/companion', {
			method: 'POST',
			headers: JSON_HEADERS,
			body: JSON.stringify(body)
		});
		if (!res.ok) throw new Error(String(res.status));
		const r = (await res.json()) as CompanionReply;
		if (typeof r?.reply !== 'string' || !Array.isArray(r.picks)) throw new Error('bad reply');
		remaining = r.remaining ?? remaining; // a catalog answer spends no turn and says nothing about them
		return r;
	}
	const problem = (e: unknown) =>
		e instanceof Error && e.message === '429'
			? 'MovieLoom is busy right now. Wait a moment and try again.'
			: "Couldn't reach MovieLoom. Check your connection and try again.";
	const behavior = () => (prefersReducedMotion.current ? 'auto' : 'smooth') as ScrollBehavior;

	async function send(message: string, o: { label?: string; again?: boolean } = {}) {
		const msg = message.trim();
		if (!msg || pending) return;
		if (bytes(msg) > MAX_USER_BYTES) {
			error = 'That message is too long. Please keep it to a couple of sentences.';
			retry = null;
			return;
		}
		error = null;
		said = '';
		pending = 'turn';
		if (!o.again) {
			turns.push(
				o.label
					? { role: 'user', text: o.label, sent: msg, mode }
					: { role: 'user', text: msg, mode }
			);
			text = '';
		}
		// The request goes to the top of the screen, where its answer will appear under it.
		const show = async () => {
			await tick();
			[...(logBox?.querySelectorAll('[data-request]') ?? [])]
				.at(-1)
				?.scrollIntoView({ block: 'start', behavior: behavior() });
		};
		void show();
		try {
			const r = await post(msg, turns.slice(0, -1)); // the request itself is not part of the history
			turns.push({ role: 'assistant', text: r.reply, reply: r });
			await show();
		} catch (e) {
			fail(problem(e), () => void send(msg, { ...o, again: true }));
			await tick();
			errorBox?.focus();
		} finally {
			pending = null;
		}
		if (!error) input?.focus({ preventScroll: true });
	}

	/** What the latest answer was asked in: its buttons stay with it, whatever is selected since. */
	const askedIn = () => turns.findLast((t) => t.role === 'user')?.mode ?? mode;
	function different() {
		mode = askedIn();
		void send(followUp(turns, 'six more'), { label: 'Different picks' });
	}
	/** The request was for the other kind: ask it again there, in place of the answer that said so. */
	function switchTo(kind: MediaKind) {
		const asked = turns.findLast((t) => t.role === 'user');
		if (!asked || pending) return;
		turns.splice(-2);
		mode = kind;
		void send(asked.sent ?? asked.text, asked.sent ? { label: asked.text } : {});
	}

	/** "Show more": the same request again, into the same row. */
	async function more() {
		const at = turns.length - 1;
		const row = turns[at]?.reply;
		if (!row || pending) return;
		error = null;
		said = '';
		pending = 'more';
		try {
			const r = await post(followUp(turns), turns, askedIn());
			const have = new Set(row.picks.map((p) => p.film.id));
			const fresh = r.picks.filter((p) => !have.has(p.film.id));
			row.picks.push(...fresh);
			row.hasMore = !!r.hasMore && fresh.length > 0;
			said = fresh.length
				? `${fresh.length} more ${fresh.length === 1 ? 'title' : 'titles'} added.`
				: ''; // the line about no more matches says it
			await tick();
			if (fresh.length)
				document
					.getElementById(`pick-${fresh[0].film.id}`)
					?.scrollIntoView({ inline: 'start', block: 'nearest', behavior: behavior() });
			// The pressed button is gone when nothing is left: the next one takes the focus.
			if (!row.hasMore) refineButton?.focus({ preventScroll: true });
		} catch (e) {
			fail(problem(e), () => void more());
			await tick();
			errorBox?.focus();
		} finally {
			pending = null;
		}
	}

	/** Puts the cursor in the composer, after any words to start from. */
	function compose(start = '') {
		if (start) text = start;
		input?.focus();
		void tick().then(() => input?.setSelectionRange(text.length, text.length));
	}
	const pill =
		'inline-flex min-h-11 items-center gap-2 rounded-full bg-ink/10 px-4.5 text-sm font-semibold text-ink ring-1 ring-ink/12 backdrop-blur-md ring-inset transition-colors duration-(--duration-fast) hover:bg-ink/20 aria-disabled:cursor-progress aria-disabled:opacity-60';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
{#snippet starters()}
	<ul class={['starters', { 'mx-auto': empty }]}>
		{#each ask.starters as s (s.label)}
			<li><button type="button" class={pill} onclick={() => send(s.ask)}>{s.label}</button></li>
		{/each}
		<li>
			<button type="button" class={pill} onclick={() => compose(LIKE)}> Like one I loved </button>
		</li>
	</ul>
{/snippet}

<Ambient src={lit?.backdropUrl ?? lit?.posterUrl} />
{#if empty}<div class="loom" aria-hidden="true"></div>{/if}

<div class={['ask', { empty }]}>
	<h1 class={empty ? 'page-x text-center text-display text-balance' : 'sr-only'}>
		{empty ? 'What do you feel like watching?' : 'Ask MovieLoom'}
	</h1>

	<!-- The log is the live region: each new reply is announced once, in order. -->
	<div
		bind:this={logBox}
		role="log"
		aria-live="polite"
		aria-relevant="additions"
		aria-label="Conversation with MovieLoom"
		class="grid grid-cols-[minmax(0,1fr)] content-start gap-10 md:gap-14"
	>
		{#each turns as t, i (i)}
			{#if t.role === 'user'}
				{const to = $derived(changedTo(i))}
				{#if to}
					<p class="page-x -mb-9 text-sm font-semibold text-ink-muted md:-mb-13">
						Switched to {nameOf(to)}
					</p>
				{/if}
				<!-- A request heads its answer the way a title heads a shelf. -->
				<h2
					data-request
					class="page-x -mb-7 scroll-mt-24 [overflow-wrap:anywhere] md:-mb-11 {t.text.length > 90
						? 'text-xl'
						: 'text-3xl'}"
				>
					<span class="sr-only">You: </span>{t.text}
				</h2>
			{:else if t.reply}
				{const note = $derived(noteOf(i))}
				{const latest = $derived(i === turns.length - 1)}
				<div class="grid grid-cols-[minmax(0,1fr)] gap-1">
					<div class="page-x grid gap-3">
						<p class="max-w-[60ch] text-lg leading-relaxed [overflow-wrap:anywhere] text-ink-soft">
							<span class="sr-only">MovieLoom: </span>{t.text}
							{#if t.reply.personal && t.reply.picks.length}
								<span class="text-ink-muted">
									{t.reply.personal === 'library'
										? 'From your own library.'
										: 'Titles you have watched are left out.'}
								</span>
							{/if}
						</p>
						{#if note}
							<p
								class="flex w-fit max-w-[88ch] gap-2.5 rounded-lg bg-ink/7 px-4 py-2.5 text-sm text-ink-soft"
								data-testid="fallback-note"
							>
								<span class="shrink-0 text-ink-muted"><Icon name="info" size={18} /></span>
								<span>
									{note}
									{#if t.reply.why === 'ip_limit'}
										<a
											href={loginHref(page.url.pathname, page.url.search)}
											class="font-semibold text-ink underline"
										>
											Sign in for more
										</a>.
									{/if}
								</span>
							</p>
						{/if}
					</div>
					{#if t.reply.picks.length}
						<CompanionPicks
							picks={t.reply.picks}
							title="Picks for “{turns[i - 1]?.text ?? 'your request'}”"
							loading={latest && pending === 'more' ? 5 : 0}
						/>
					{/if}
					{#if latest && pending !== 'turn'}
						<div
							class="page-x flex flex-wrap items-center gap-2.5 {t.reply.picks.length
								? ''
								: 'pt-4'}"
						>
							{#if t.reply.picks.length}
								<div class="chip-row sm:gap-2.5">
									{#if t.reply.hasMore}
										<button
											type="button"
											class={pill}
											aria-disabled={pending === 'more'}
											onclick={more}
										>
											<Icon name="plus" size={17} />
											{pending === 'more' ? 'Finding more…' : 'Show more'}
										</button>
										<button
											type="button"
											class={pill}
											aria-disabled={pending === 'more'}
											onclick={different}
										>
											<Icon name="refresh" size={17} /> Different picks
										</button>
									{/if}
									<button
										type="button"
										bind:this={refineButton}
										class={pill}
										onclick={() => compose()}
									>
										<Icon name="sliders" size={17} /> Refine picks
									</button>
								</div>
							{:else if t.reply.switchTo}
								{const to = $derived(t.reply.switchTo)}
								<button type="button" class={pill} onclick={() => switchTo(to)}>
									Switch to {nameOf(to)}
								</button>
							{:else}
								{@render starters()}
							{/if}
							<p role="status" class="text-sm text-ink-muted empty:hidden">
								{said}
								{#if t.reply.picks.length && !t.reply.hasMore && !pending}Nothing else matches this
									request.{/if}
							</p>
						</div>
					{/if}
				</div>
			{/if}
		{/each}
		{#if pending === 'turn'}
			<div aria-busy="true">
				<p class="page-x flex items-center gap-2.5 text-lg text-ink-muted" role="status">
					<span class="animate-pulse-soft text-ink"><Icon name="ask" size={20} /></span>
					Finding {askedIn() === 'show' ? 'TV shows' : 'movies'}…
				</p>
				<CompanionPicks picks={[]} title="Loading" loading={5} />
			</div>
		{/if}
	</div>

	{#if error}
		<div class="page-x">
			<div
				bind:this={errorBox}
				tabindex="-1"
				role="alert"
				class="flex w-fit max-w-full flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-ink/8 py-3 pr-3 pl-4"
			>
				<span class="text-danger"><Icon name="alert" size={20} /></span>
				<p>{error}</p>
				{#if retry}<Button onclick={retry}>Try again</Button>{/if}
			</div>
		</div>
	{/if}

	<!-- Docked once there is a conversation: it keeps its own room at the end, and the page ends at its edge. -->
	<form
		class="composer page-x"
		onsubmit={(e) => {
			e.preventDefault();
			void send(text);
		}}
	>
		<div class="mx-auto grid w-full max-w-3xl">
			{#if empty}<fieldset
					class="mx-auto mb-3 flex w-fit rounded-full bg-raised/95 p-0.5 ring-1 ring-ink/12 ring-inset"
					disabled={!!pending}
				>
					<legend class="sr-only">Recommend</legend>
					{#each KINDS as k (k.value)}
						<label
							class="relative inline-flex min-h-10 cursor-pointer items-center rounded-full px-4.5 text-sm font-semibold whitespace-nowrap text-ink-soft transition-colors duration-(--duration-fast) hover:text-ink has-checked:bg-ink has-checked:text-canvas has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
						>
							<input
								type="radio"
								name="ask-mode"
								value={k.value}
								bind:group={mode}
								class="absolute inset-0 cursor-pointer opacity-0"
							/>
							{k.label}
						</label>
					{/each}
				</fieldset>{/if}
			<label for="ask-input" class="sr-only">{ask.label}</label>
			<div
				class="flex items-end gap-2 rounded-[1.75rem] bg-raised/95 p-1.5 {empty
					? 'pl-3'
					: ''} shadow-pop ring-1 ring-ink/12 transition-shadow duration-(--duration-base) ring-inset focus-within:ring-2 focus-within:ring-ink/60"
			>
				{#if !empty}
					<Dropdown
						label="Recommend"
						icon={mode === 'show' ? 'tv' : 'film'}
						value={mode}
						options={KINDS}
						onselect={(m: MediaKind) => (mode = m)}
					/>
				{/if}
				<textarea
					id="ask-input"
					bind:this={input}
					bind:value={text}
					rows="1"
					maxlength="500"
					enterkeyhint="send"
					autocomplete="off"
					placeholder={empty ? ask.hint : roomy.current ? ask.next : 'Ask again'}
					aria-describedby="ask-help"
					class="quiet-scroll max-h-40 min-h-11 w-full min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 text-base text-ink outline-none placeholder:text-ink-muted focus-visible:shadow-none!"
					onkeydown={(e) => {
						if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
							e.preventDefault();
							void send(text);
						}
					}}></textarea>
				<button
					type="submit"
					aria-label="Ask"
					title="Ask"
					disabled={!!pending || !text.trim()}
					class="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-canvas transition-[background-color,color,scale] duration-(--duration-fast) hover:bg-ink-soft active:scale-94 disabled:cursor-not-allowed disabled:bg-ink/12 disabled:text-ink-muted"
				>
					<Icon name="arrow-up" size={20} />
				</button>
			</div>
			<div
				class="flex min-h-11 items-center gap-4 px-3 text-xs text-ink-muted {empty
					? 'justify-center text-center'
					: 'justify-between'}"
			>
				<p id="ask-help" class="flex flex-wrap gap-x-3 {empty ? 'justify-center' : ''}">
					{#if remaining !== undefined}<span>
							{remaining} AI {remaining === 1 ? 'turn' : 'turns'} left today
						</span>{/if}
					<span>
						{empty ? 'Chats stay in this tab and end when you close it.' : 'AI can be wrong.'}
					</span>
				</p>
				{#if !empty}
					<button
						type="button"
						onclick={reset}
						disabled={!!pending}
						class="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink disabled:opacity-50"
					>
						<Icon name="plus" size={15} /> New chat
					</button>
				{/if}
			</div>
		</div>
	</form>

	{#if empty}<div class="page-x">{@render starters()}</div>{/if}
</div>

<style>
	/* Five posters fill the reading width; beyond it the row runs on into the gutter and fades, like every other shelf. */
	.ask {
		--page-gutter: max(clamp(1rem, 3.9vw, 4.5rem), calc((100vw - 74rem) / 2));
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		gap: 2.5rem;
		padding-top: 2rem;
	}
	.empty {
		align-content: center;
		gap: 1.25rem;
		min-height: calc(100svh - var(--header-h) - var(--nav-h));
		padding-block: 1rem 4rem;
	}
	/* Empty but present, so assistive tech announces the first reply; it takes no gap. */
	.empty [role='log'] {
		position: absolute;
	}
	/* One row: it scrolls sideways where five do not fit. */
	.starters {
		display: flex;
		gap: 0.625rem;
		width: fit-content;
		max-width: 100%;
		padding-block: 0.25rem;
		overflow-x: auto;
		white-space: nowrap;
		scrollbar-width: none;
	}
	.starters > :global(li) {
		flex-shrink: 0;
	}
	/* The composer keeps to the bottom, so it stays put while an answer loads. */
	.ask:not(.empty) {
		display: flex;
		flex-direction: column;
		min-height: calc(100svh - var(--header-h) - var(--nav-h));
	}
	.ask:not(.empty) .composer {
		position: sticky;
		z-index: 10;
		margin-top: auto;
		bottom: var(--nav-h);
		padding-top: 0.75rem;
		/* A solid edge: what scrolls past ends here, as it does at the header, and nothing is dimmed on its way. */
		background: var(--color-canvas);
	}
	/* Tabbing to a card never leaves it behind the composer or the header. */
	:global(html:has(.composer)) {
		scroll-padding-bottom: calc(var(--nav-h) + 9rem);
	}
	/* MovieLoom's own artwork, film woven on a loom, lit from the middle and gone before the edges. */
	.loom {
		position: absolute;
		inset: calc(var(--header-h) * -1) 0 auto;
		z-index: -1;
		height: 100svh;
		background: url('/loom.svg') 50% 40% / cover no-repeat;
		opacity: 0.7;
		mask-image: linear-gradient(to bottom, #000 40%, transparent 96%);
	}
	.loom::after {
		content: '';
		position: absolute;
		inset: 0;
		background: radial-gradient(
			ellipse 62% 58% at 50% 50%,
			rgb(9 9 11 / 0.92) 20%,
			rgb(9 9 11 / 0.4) 100%
		);
	}
</style>
