<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import type { CompanionReply, CompanionWhy, HistoryTurn } from '../../routes/api/companion/types';
	import Ambient from './Ambient.svelte';
	import Button from './Button.svelte';
	import Skeleton from './Skeleton.svelte';
	import CompanionPicks from './CompanionPicks.svelte';
	import { clearChatSession, loadChatSession, saveChatSession } from '../chat-session';
	import Icon from '../ui/Icon.svelte';
	import { MAX_COMPANION_PICKS } from '../../routes/api/companion/types';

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
		reply?: CompanionReply;
	}

	const STARTERS = [
		'Movies with a great plot twist',
		'Thrillers that keep you guessing',
		'Highly rated romantic comedies from the 2000s',
		'Horror without supernatural elements',
		'Good Filipino movies',
		'Feel-good films the whole family can watch'
	];
	const NOTES: Partial<Record<CompanionWhy, string>> = {
		disabled: 'The AI companion is switched off right now. These come straight from the catalog.',
		breaker:
			'The AI companion is resting until 8:00 am Philippine time. These come straight from the catalog.',
		budget: 'The AI companion has reached its daily limit. These come straight from the catalog.',
		rate: 'The AI companion is busy. These come straight from the catalog.',
		user_limit:
			"You've used today's AI turns (they reset at 8:00 am Philippine time). These come straight from the catalog.",
		ip_limit:
			"You've used today's free AI turns. Sign in for more, or come back after 8:00 am Philippine time. These come straight from the catalog.",
		failed: "The AI companion couldn't answer just now. These come straight from the catalog."
	};

	let turns = $state<Turn[]>([]);
	let text = $state('');
	let pending = $state(false);
	let error = $state<string | null>(null);
	let lastMessage = $state('');
	let remaining = $state<number | undefined>();
	let input = $state<HTMLTextAreaElement>();
	let errorBox = $state<HTMLDivElement>();
	let logBox = $state<HTMLDivElement>();

	// The page takes its light from the first film of the latest answer.
	const lit = $derived(turns.findLast((t) => t.reply?.picks.length)?.reply?.picks[0].film);

	const JSON_HEADERS = { 'content-type': 'application/json' };

	function reset() {
		turns = [];
		error = null;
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

	// The conversation lives in this tab only (chat-session.ts): back from a film page or Quick View, after a refresh, or from
	// another tab, it is still here; closing the tab ends it.
	let restored = false;
	onMount(() => {
		const saved = loadChatSession<Turn>(page.data.chatOwner ?? 'anon');
		if (saved) {
			turns = saved.turns;
			remaining = saved.remaining;
		}
		restored = true;
	});
	$effect(() => {
		const owner = page.data.chatOwner ?? 'anon';
		const snapshot = { owner, turns: $state.snapshot(turns), remaining };
		if (restored && snapshot.turns.length) saveChatSession(snapshot); // New chat clears it itself
	});

	// ---- sending ----------------------------------------------------------------------------------------------------
	const history = (from: Turn[]): HistoryTurn[] =>
		from
			.slice(-MAX_HISTORY)
			.map((t) => ({ role: t.role, content: clipBytes(t.text, MAX_USER_BYTES) }));

	async function send(message: string, retry = false) {
		const msg = message.trim();
		if (!msg || pending) return;
		if (bytes(msg) > MAX_USER_BYTES) {
			error = 'That message is too long. Please keep it to a couple of sentences.';
			return;
		}
		error = null;
		pending = true;
		lastMessage = msg;
		// Everything the answer needs rides along from this tab; the server keeps none of it.
		const lastReply = turns.findLast((turn) => turn.reply)?.reply;
		const body: Record<string, unknown> = { message: msg };
		// On retry the user turn is already in the log, so it is not part of the history.
		body.history = history(retry ? turns.slice(0, -1) : turns);
		body.lastYears = (lastReply?.picks ?? [])
			.slice(0, MAX_COMPANION_PICKS)
			.flatMap(({ film }) => (film.year === null ? [] : [film.year]));
		body.shown = [
			...new Set(turns.flatMap((turn) => turn.reply?.picks.map(({ film }) => film.id) ?? []))
		].slice(-80);
		if (lastReply?.intent) body.intent = lastReply.intent;
		if (!retry) {
			turns.push({ role: 'user', text: msg });
			text = '';
		}
		try {
			const res = await fetch('/api/companion', {
				method: 'POST',
				headers: JSON_HEADERS,
				body: JSON.stringify(body)
			});
			if (!res.ok) throw new Error(String(res.status));
			const r = (await res.json()) as CompanionReply;
			if (typeof r?.reply !== 'string' || !Array.isArray(r.picks)) throw new Error('bad reply');
			turns.push({ role: 'assistant', text: r.reply, reply: r });
			remaining = r.remaining;
			// The reply lands above the input; on a phone that is off screen unless we bring it into view.
			await tick();
			logBox?.lastElementChild?.scrollIntoView({ block: 'start' });
		} catch (e) {
			const m = e instanceof Error ? e.message : '';
			error =
				m === '429'
					? 'MovieLoom is busy right now. Wait a moment and try again.'
					: "Couldn't reach MovieLoom. Check your connection and try again.";
			await tick();
			errorBox?.focus();
		} finally {
			pending = false;
		}
		if (!error) input?.focus({ preventScroll: true });
	}
</script>

<Ambient src={lit?.backdropUrl ?? lit?.posterUrl} />

<div class="grid w-full min-w-0 content-start gap-7">
	{#if !turns.length}
		<section aria-label="Suggestions" class="grid gap-3">
			<p class="text-sm text-ink-muted">Try one of these, or write your own below.</p>
			<ul class="grid gap-2 sm:grid-cols-2">
				{#each STARTERS as s (s)}
					<li class="grid">
						<button
							type="button"
							onclick={() => send(s)}
							class="min-h-11 rounded-lg bg-ink/7 px-4 py-3.5 text-left text-base text-ink transition-colors duration-(--duration-fast) hover:bg-ink/13"
						>
							{s}
						</button>
					</li>
				{/each}
			</ul>
			<p class="text-sm text-ink-muted">
				This chat stays in this tab only and is gone when you close it. Nothing is saved to your
				account.
			</p>
		</section>
	{/if}

	<!-- The log is the live region: each new reply is announced once, in order. -->
	<div
		bind:this={logBox}
		role="log"
		aria-live="polite"
		aria-relevant="additions"
		aria-label="Conversation with the MovieLoom companion"
		class="grid gap-7"
	>
		{#each turns as t, i (i)}
			{#if t.role === 'user'}
				<div class="justify-self-end">
					<p
						class="max-w-[34rem] rounded-[1.25rem] bg-ink/14 px-4 py-2.5 [overflow-wrap:anywhere] text-ink"
					>
						<span class="sr-only">You: </span>{t.text}
					</p>
				</div>
			{:else if t.reply}
				<div class="scroll-mt-20">
					<p class="leading-relaxed [overflow-wrap:anywhere]">
						<span class="sr-only">MovieLoom: </span>{t.text}
					</p>
					{#if t.reply.mode !== 'ai' && t.reply.why && NOTES[t.reply.why]}
						<p class="mt-2 flex gap-2 text-sm text-ink-muted" data-testid="fallback-note">
							<span class="mt-0.5 shrink-0"><Icon name="alert" size={16} /></span>
							{NOTES[t.reply.why]}
						</p>
					{/if}
					{#if t.reply.picks.length}<CompanionPicks picks={t.reply.picks} />{/if}
					{#if t.reply.personal && t.reply.picks.length}
						<p class="mt-3 text-sm text-ink-muted">
							{t.reply.personal === 'library'
								? 'Chosen from your own library.'
								: 'General picks, with films you have watched left out.'}
						</p>
					{/if}
					{#if t.reply.hasMore && t.reply.picks.length && i === turns.length - 1}
						<div class="mt-4">
							<Button variant="secondary" disabled={pending} onclick={() => send('more')}>
								Show more
							</Button>
						</div>
					{/if}
				</div>
			{/if}
		{/each}
		{#if pending}
			<div class="grid max-w-[44rem] gap-4" aria-busy="true">
				<p class="text-ink-muted" role="status">Looking through the catalog…</p>
				<div class="grid grid-cols-[5rem_1fr] gap-4 sm:grid-cols-[6.5rem_1fr]">
					<Skeleton shape="poster" />
					<div class="grid content-start gap-3 pt-1">
						<Skeleton shape="line" class="w-2/3" />
						<Skeleton shape="line" class="w-1/4" />
						<Skeleton shape="line" />
						<Skeleton shape="line" class="w-5/6" />
					</div>
				</div>
			</div>
		{/if}
	</div>

	{#if error}
		<div
			bind:this={errorBox}
			tabindex="-1"
			role="alert"
			class="flex flex-wrap items-center gap-3 rounded-lg border border-line-strong bg-surface p-3"
		>
			<span class="text-danger"><Icon name="alert" size={20} /></span>
			<p class="flex-1">{error}</p>
			{#if lastMessage && turns.at(-1)?.role === 'user'}
				<Button onclick={() => send(lastMessage, true)}>Try again</Button>
			{/if}
		</div>
	{/if}

	<!-- Docked: stays in reach while the replies scroll, above the phone nav bar. -->
	<form
		class="composer sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 grid gap-1 pb-2 lg:bottom-0"
		onsubmit={(e) => {
			e.preventDefault();
			void send(text);
		}}
	>
		<label for="ask-input" class="sr-only">Ask for a movie</label>
		<div
			class="flex items-end gap-2 rounded-[1.75rem] bg-raised p-2 pl-3 shadow-pop focus-within:ring-2 focus-within:ring-ink/60"
		>
			<textarea
				id="ask-input"
				bind:this={input}
				bind:value={text}
				rows="1"
				maxlength="500"
				enterkeyhint="send"
				autocomplete="off"
				placeholder="Describe what you feel like watching, or name a film you liked"
				aria-describedby="ask-help"
				class="max-h-40 min-h-11 w-full min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 text-base text-ink outline-none placeholder:text-ink-muted"
				onkeydown={(e) => {
					if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
						e.preventDefault();
						void send(text);
					}
				}}></textarea>
			<Button variant="primary" type="submit" disabled={pending || !text.trim()}>
				{pending ? 'Thinking…' : 'Ask'}
			</Button>
		</div>
		<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
			<p id="ask-help" class="text-xs text-ink-muted">
				{#if remaining !== undefined}{remaining} AI {remaining === 1 ? 'turn' : 'turns'} left today.{/if}
				AI can be wrong, so check the film page. Built with Llama.
			</p>
			{#if turns.length}
				<button
					type="button"
					onclick={reset}
					class="inline-flex min-h-11 items-center text-sm font-semibold text-ink-muted hover:text-ink"
				>
					New chat
				</button>
			{/if}
		</div>
	</form>
</div>
