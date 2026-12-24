<script lang="ts">
	import { tick } from 'svelte';
	import type { CompanionReply, CompanionWhy, HistoryTurn } from '../../routes/api/companion/types';
	import Button from './Button.svelte';
	import CompanionPicks from './CompanionPicks.svelte';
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
		'Recommend a scary Filipino movie',
		'Gusto ko ng nakakaiyak na pelikula',
		'Something funny from the 1990s'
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

	// The Mature setting is a display preference kept in a cookie (same one the account toggle writes), so it can be
	// switched on here without signing in; the server reads it on the next request.
	async function showMature(message: string) {
		document.cookie = 'ml_mature=1; Path=/; Max-Age=31536000; SameSite=Lax';
		await send(message);
	}

	let turns = $state<Turn[]>([]);
	let text = $state('');
	let pending = $state(false);
	let error = $state<string | null>(null);
	let lastMessage = '';
	let remaining = $state<number | undefined>();
	let input = $state<HTMLTextAreaElement>();
	let errorBox = $state<HTMLDivElement>();
	let logBox = $state<HTMLDivElement>();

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
		// On retry the user turn is already in the log, so it is not part of the history.
		const sentHistory = history(retry ? turns.slice(0, -1) : turns);
		const lastYears = (turns.findLast((turn) => turn.reply)?.reply?.picks ?? [])
			.slice(0, MAX_COMPANION_PICKS)
			.flatMap(({ film }) => (film.year === null ? [] : [film.year]));
		const shown = [
			...new Set(turns.flatMap((turn) => turn.reply?.picks.map(({ film }) => film.id) ?? []))
		].slice(-30);
		if (!retry) {
			turns.push({ role: 'user', text: msg });
			text = '';
		}
		try {
			const res = await fetch('/api/companion', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ message: msg, history: sentHistory, lastYears, shown })
			});
			if (!res.ok) throw new Error(String(res.status));
			const r = (await res.json()) as CompanionReply;
			if (typeof r?.reply !== 'string' || !Array.isArray(r.picks)) throw new Error('bad reply');
			turns.push({ role: 'assistant', text: r.reply, reply: r });
			remaining = r.remaining;
			// The reply lands above the input; on a phone that is off screen unless we bring it into view.
			await tick();
			logBox?.querySelector(':scope > div:last-of-type')?.scrollIntoView({ block: 'start' });
		} catch (e) {
			error =
				e instanceof Error && e.message === '429'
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

<div class="grid gap-4">
	<!-- The log is the live region: each new reply is announced once, in order. -->
	<div
		bind:this={logBox}
		role="log"
		aria-live="polite"
		aria-relevant="additions"
		aria-label="Conversation with the MovieLoom companion"
		aria-busy={pending}
		class="grid gap-4"
	>
		{#each turns as t, i (i)}
			{#if t.role === 'user'}
				<div class="justify-self-end">
					<p
						class="max-w-prose rounded-2xl rounded-br-sm bg-accent-deep px-4 py-2 [overflow-wrap:anywhere] text-accent-ink"
					>
						<span class="sr-only">You: </span>{t.text}
					</p>
				</div>
			{:else if t.reply}
				<div class="max-w-prose scroll-mt-32 md:scroll-mt-20">
					<p class="[overflow-wrap:anywhere]"><span class="sr-only">MovieLoom: </span>{t.text}</p>
					{#if t.reply.mode !== 'ai' && t.reply.why && NOTES[t.reply.why]}
						<p class="mt-2 flex gap-2 text-sm text-ink-muted" data-testid="fallback-note">
							<span class="mt-0.5 shrink-0"><Icon name="alert" size={16} /></span>
							{NOTES[t.reply.why]}
						</p>
					{/if}
					{#if t.reply.picks.length}<CompanionPicks picks={t.reply.picks} />{/if}
					{#if t.reply.personal && t.reply.picks.length}
						<p class="mt-2 text-sm text-ink-muted">
							{t.reply.personal === 'library'
								? 'Chosen from your own library.'
								: 'General picks, with films you have watched left out.'}
						</p>
					{/if}
					{#if t.reply.hiddenMature && i === turns.length - 1 && turns[i - 1]?.role === 'user'}
						<div class="mt-3">
							<Button variant="secondary" onclick={() => showMature(turns[i - 1].text)}>
								Show mature films ({t.reply.hiddenMature} more)
							</Button>
							<p class="mt-1 text-sm text-ink-muted">
								Mature means no all-ages rating is on record. You can change this any time on your
								Account page.
							</p>
						</div>
					{/if}
				</div>
			{/if}
		{/each}
		{#if pending}
			<p class="text-ink-muted" role="status">Looking through the catalog…</p>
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
			<Button onclick={() => send(lastMessage, true)}>Try again</Button>
		</div>
	{/if}

	{#if !turns.length}
		<div class="flex flex-wrap gap-2" aria-label="Example questions" role="group">
			{#each STARTERS as s (s)}
				<Button variant="secondary" onclick={() => send(s)}>{s}</Button>
			{/each}
		</div>
	{/if}

	<form
		class="grid gap-2"
		onsubmit={(e) => {
			e.preventDefault();
			void send(text);
		}}
	>
		<label for="ask-input" class="sr-only">Ask for a movie</label>
		<textarea
			id="ask-input"
			bind:this={input}
			bind:value={text}
			rows="2"
			maxlength="500"
			enterkeyhint="send"
			autocomplete="off"
			placeholder="English or Taglish, for example: gusto ko ng kilig na movie"
			aria-describedby="ask-help"
			class="w-full rounded-lg border border-line-strong bg-surface px-4 py-3 text-base text-ink placeholder:text-ink-muted focus:border-ink"
			onkeydown={(e) => {
				if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
					e.preventDefault();
					void send(text);
				}
			}}></textarea>
		<div class="flex flex-wrap items-center justify-between gap-3">
			<p id="ask-help" class="text-sm text-ink-muted">
				{#if remaining !== undefined}{remaining} AI {remaining === 1 ? 'turn' : 'turns'} left today.{/if}
				AI can be wrong, so check the film page. Built with Llama.
			</p>
			<Button variant="primary" type="submit" disabled={pending || !text.trim()}>
				{pending ? 'Thinking…' : 'Ask'}
			</Button>
		</div>
	</form>
</div>
