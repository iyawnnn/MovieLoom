<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import type { CompanionReply, CompanionWhy, HistoryTurn } from '../../routes/api/companion/types';
	import Button from './Button.svelte';
	import Skeleton from './Skeleton.svelte';
	import CompanionPicks from './CompanionPicks.svelte';
	import ChatHistory from './ChatHistory.svelte';
	import type { ChatItem } from '../chat-types';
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
		/** Server id of a saved message: the cursor for paging back through a long chat. */
		mid?: number;
	}
	/** Someone who is not signed in keeps the chat in this tab only: it survives a refresh, then it is gone. */
	const TEMP_KEY = 'ml-ask-temp';
	const TEMP_TURNS = 20;

	const STARTERS = [
		'Recommend a scary Filipino movie',
		'Gusto ko ng nakakaiyak na pelikula',
		'Something funny from the 1990s',
		'A short movie for tonight',
		'Feel-good films the whole family can watch',
		'Slow, thoughtful sci-fi'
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

	const signedIn = $derived(!!page.data.user);

	let turns = $state<Turn[]>([]);
	let text = $state('');
	let pending = $state(false);
	let error = $state<string | null>(null);
	let lastMessage = $state('');
	let remaining = $state<number | undefined>();
	let input = $state<HTMLTextAreaElement>();
	let errorBox = $state<HTMLDivElement>();
	let logBox = $state<HTMLDivElement>();

	// Saved chats (signed-in only).
	let chats = $state<ChatItem[]>([]);
	let chatsNext = $state<string | null>(null);
	let chatsLoading = $state(false);
	let chatsFailed = $state(false);
	let currentId = $state<string | null>(null);
	let opening = $state(false);
	let hasEarlier = $state(false);
	let unsaved = $state(false);
	let historyOpen = $state(false);
	let historyTrigger = $state<HTMLButtonElement>();

	const JSON_HEADERS = { 'content-type': 'application/json' };
	// Only the query of the page we are already on changes, so there is nothing to resolve.
	/* eslint-disable svelte/no-navigation-without-resolve */
	const setUrl = (id: string | null) => void replaceState(id ? `/ask?c=${id}` : '/ask', page.state);
	/* eslint-enable svelte/no-navigation-without-resolve */

	function reset() {
		turns = [];
		error = null;
		text = '';
		unsaved = false;
		hasEarlier = false;
		currentId = null;
		if (signedIn) setUrl(null);
		else sessionStorage.removeItem(TEMP_KEY);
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

	// ---- saved chats ------------------------------------------------------------------------------------------------
	async function loadChats(before?: string) {
		chatsLoading = true;
		chatsFailed = false;
		try {
			const res = await fetch(
				'/api/conversations' + (before ? `?before=${encodeURIComponent(before)}` : '')
			);
			if (!res.ok) throw new Error(String(res.status));
			const d = (await res.json()) as { items: ChatItem[]; next: string | null };
			chats = before ? [...chats, ...d.items] : d.items;
			chatsNext = d.next;
		} catch {
			chatsFailed = true;
		} finally {
			chatsLoading = false;
		}
	}

	interface SavedMessage {
		id: number;
		role: 'user' | 'assistant';
		content: string;
		meta: {
			mode?: CompanionReply['mode'];
			why?: CompanionWhy;
			hasMore?: boolean;
			hiddenMature?: number;
			notFound?: boolean;
		};
		picks: CompanionReply['picks'];
	}
	const toTurn = (m: SavedMessage): Turn =>
		m.role === 'user'
			? { role: 'user', text: m.content, mid: m.id }
			: {
					role: 'assistant',
					text: m.content,
					mid: m.id,
					reply: {
						reply: m.content,
						picks: m.picks,
						notFound: !!m.meta.notFound,
						mode: m.meta.mode ?? 'catalog',
						why: m.meta.why,
						hasMore: m.meta.hasMore,
						hiddenMature: m.meta.hiddenMature
					}
				};

	async function openChat(id: string, earlier = false) {
		if (opening) return;
		opening = true;
		error = null;
		try {
			const before = earlier ? turns[0]?.mid : undefined;
			const res = await fetch(`/api/conversations/${id}` + (before ? `?before=${before}` : ''));
			if (res.status === 404) {
				if (!earlier) {
					currentId = null;
					turns = [];
					setUrl(null);
					error =
						'That chat is no longer available. Start a new one, or pick another from your list.';
				}
				return;
			}
			if (!res.ok) throw new Error(String(res.status));
			const c = (await res.json()) as {
				id: string;
				messages: SavedMessage[];
				hasEarlier: boolean;
			};
			const loaded = c.messages.map(toTurn);
			turns = earlier ? [...loaded, ...turns] : loaded;
			hasEarlier = c.hasEarlier;
			if (!earlier) {
				currentId = c.id;
				unsaved = false;
				setUrl(c.id);
				historyOpen = false;
				await tick();
				logBox?.lastElementChild?.scrollIntoView({ block: 'start' });
			}
		} catch {
			error = "Couldn't open that chat. Check your connection and try again.";
		} finally {
			opening = false;
		}
	}

	async function renameChat(id: string, title: string) {
		const res = await fetch(`/api/conversations/${id}`, {
			method: 'PATCH',
			headers: JSON_HEADERS,
			body: JSON.stringify({ title })
		}).catch(() => null);
		if (res?.ok) {
			const d = (await res.json()) as { title: string };
			chats = chats.map((c) => (c.id === id ? { ...c, title: d.title } : c));
		} else error = "Couldn't rename that chat. Try again.";
	}
	async function deleteChat(id: string) {
		const res = await fetch(`/api/conversations/${id}`, {
			method: 'DELETE',
			headers: JSON_HEADERS,
			body: '{}'
		}).catch(() => null);
		if (res?.ok || res?.status === 404) {
			chats = chats.filter((c) => c.id !== id);
			if (id === currentId) reset();
		} else error = "Couldn't delete that chat. Try again.";
	}

	// A refresh or a link brings back the chat named in the address, or the tab's own temporary chat.
	onMount(() => {
		if (signedIn) {
			void loadChats();
			const id = page.url.searchParams.get('c');
			if (id) void openChat(id);
		} else {
			try {
				const saved = JSON.parse(sessionStorage.getItem(TEMP_KEY) ?? 'null') as {
					turns?: Turn[];
					remaining?: number;
				} | null;
				if (Array.isArray(saved?.turns)) turns = saved.turns.slice(-TEMP_TURNS);
				remaining = saved?.remaining;
			} catch {
				sessionStorage.removeItem(TEMP_KEY);
			}
		}
	});
	$effect(() => {
		if (signedIn || !turns.length) return;
		try {
			sessionStorage.setItem(
				TEMP_KEY,
				JSON.stringify({ turns: turns.slice(-TEMP_TURNS), remaining })
			);
		} catch {
			// Storage full or blocked: the chat simply is not kept across a refresh.
		}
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
		// A saved chat keeps its own history, shown films and intent on the server. A temporary one sends them.
		const lastReply = turns.findLast((turn) => turn.reply)?.reply;
		const body: Record<string, unknown> = { message: msg };
		if (signedIn) body.conversationId = currentId ?? 'new';
		else {
			// On retry the user turn is already in the log, so it is not part of the history.
			body.history = history(retry ? turns.slice(0, -1) : turns);
			body.lastYears = (lastReply?.picks ?? [])
				.slice(0, MAX_COMPANION_PICKS)
				.flatMap(({ film }) => (film.year === null ? [] : [film.year]));
			body.shown = [
				...new Set(turns.flatMap((turn) => turn.reply?.picks.map(({ film }) => film.id) ?? []))
			].slice(-80);
			if (lastReply?.intent) body.intent = lastReply.intent;
		}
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
			if (res.status === 404 && signedIn && currentId) {
				currentId = null;
				setUrl(null);
				throw new Error('gone');
			}
			if (res.status === 409) throw new Error('full');
			if (res.status === 401 && signedIn) throw new Error('signed-out');
			if (!res.ok) throw new Error(String(res.status));
			const r = (await res.json()) as CompanionReply & {
				conversation?: { id: string; title: string } | null;
			};
			if (typeof r?.reply !== 'string' || !Array.isArray(r.picks)) throw new Error('bad reply');
			turns.push({ role: 'assistant', text: r.reply, reply: r });
			remaining = r.remaining;
			if (signedIn) {
				if (r.conversation) {
					const c = r.conversation;
					currentId = c.id;
					unsaved = false;
					chats = [
						{ id: c.id, title: c.title, updatedAt: new Date().toISOString() },
						...chats.filter((x) => x.id !== c.id)
					];
					setUrl(c.id);
				} else unsaved = true;
			}
			// The reply lands above the input; on a phone that is off screen unless we bring it into view.
			await tick();
			logBox?.lastElementChild?.scrollIntoView({ block: 'start' });
		} catch (e) {
			const m = e instanceof Error ? e.message : '';
			error =
				m === '429'
					? 'MovieLoom is busy right now. Wait a moment and try again.'
					: m === 'full'
						? 'This chat is full. Start a new one to keep going.'
						: m === 'gone'
							? 'That chat is no longer available, so this message was not sent. Try again to start a new chat.'
							: m === 'signed-out'
								? 'You have been signed out. Sign in again to keep your chats.'
								: "Couldn't reach MovieLoom. Check your connection and try again.";
			await tick();
			errorBox?.focus();
		} finally {
			pending = false;
		}
		if (!error) input?.focus({ preventScroll: true });
	}

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && historyOpen) {
			historyOpen = false;
			historyTrigger?.focus();
		}
	}
</script>

<svelte:window onkeydown={onKey} />

<div class="grid gap-6 {signedIn ? 'lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8' : ''}">
	{#if signedIn}
		{#if historyOpen}
			<button
				type="button"
				class="bg-black/70 fixed inset-0 z-30 lg:hidden"
				aria-label="Close chat list"
				tabindex="-1"
				onclick={() => (historyOpen = false)}
			></button>
		{/if}
		<aside
			class="{historyOpen
				? 'fixed inset-y-0 left-0 z-40 w-[min(20rem,85vw)] overflow-y-auto border-r border-line bg-canvas p-4 pt-[max(1rem,env(safe-area-inset-top))]'
				: 'max-lg:hidden'} lg:sticky lg:top-20 lg:z-auto lg:max-h-[calc(100dvh-6rem)] lg:w-auto lg:self-start lg:overflow-y-auto lg:border-0 lg:bg-transparent lg:p-0"
			aria-label="Your chats"
		>
			<div class="mb-3 flex items-center justify-between lg:hidden">
				<h2 class="font-bold">Your chats</h2>
				<button
					type="button"
					class="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-ink-muted hover:text-ink"
					onclick={() => {
						historyOpen = false;
						historyTrigger?.focus();
					}}
				>
					Close
				</button>
			</div>
			<ChatHistory
				items={chats}
				{currentId}
				loading={chatsLoading}
				failed={chatsFailed}
				more={chatsNext !== null}
				onselect={(id: string) => {
					if (id === currentId) historyOpen = false;
					else void openChat(id);
				}}
				onnew={() => {
					reset();
					historyOpen = false;
				}}
				onrename={renameChat}
				ondelete={deleteChat}
				onmore={() => chatsNext && loadChats(chatsNext)}
			/>
		</aside>
	{/if}

	<div class="grid min-w-0 content-start gap-6 {signedIn ? '' : 'mx-auto w-full max-w-3xl'}">
		{#if signedIn}
			<div class="flex items-center justify-between gap-3 lg:hidden">
				<button
					type="button"
					bind:this={historyTrigger}
					class="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-strong px-3 text-sm font-semibold text-ink hover:bg-raised"
					aria-expanded={historyOpen}
					onclick={() => (historyOpen = true)}
				>
					Your chats{chats.length ? ` (${chats.length}${chatsNext ? '+' : ''})` : ''}
				</button>
			</div>
		{/if}

		{#if !turns.length && !opening}
			<section aria-label="Suggestions" class="grid gap-3">
				<p class="text-sm text-ink-muted">Try one of these, or write your own below.</p>
				<ul class="grid gap-2 sm:grid-cols-2">
					{#each STARTERS as s (s)}
						<li class="grid">
							<button
								type="button"
								onclick={() => send(s)}
								class="min-h-11 rounded-lg border border-line bg-surface px-4 py-3 text-left text-[0.95rem] text-ink transition-colors duration-(--duration-fast) hover:border-line-strong hover:bg-raised"
							>
								{s}
							</button>
						</li>
					{/each}
				</ul>
				{#if !signedIn}
					<p class="text-sm text-ink-muted">
						This chat stays in this tab only. Sign in to save your chats and pick them up on any
						device.
					</p>
				{/if}
			</section>
		{/if}

		{#if opening}
			<div class="grid gap-3" aria-busy="true">
				<p class="text-ink-muted" role="status">Opening your chat…</p>
				<Skeleton shape="line" class="w-2/3" />
				<Skeleton shape="line" />
			</div>
		{/if}

		{#if hasEarlier}
			<button
				type="button"
				class="min-h-11 justify-self-start text-sm font-semibold text-ink-muted hover:text-ink"
				disabled={opening}
				onclick={() => currentId && openChat(currentId, true)}
			>
				Show earlier messages
			</button>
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
			{#each turns as t, i (t.mid ?? `n${i}`)}
				{#if t.role === 'user'}
					<div class="justify-self-end">
						<p
							class="max-w-[34rem] rounded-2xl rounded-br-sm bg-accent-deep px-4 py-2.5 [overflow-wrap:anywhere] text-accent-ink"
						>
							<span class="sr-only">You: </span>{t.text}
						</p>
					</div>
				{:else if t.reply}
					<div class="max-w-[44rem] scroll-mt-32 md:scroll-mt-20">
						<p class="leading-relaxed [overflow-wrap:anywhere]">
							<span class="sr-only">MovieLoom: </span>{t.text}
						</p>
						{#if t.reply.mode !== 'ai' && t.reply.why && NOTES[t.reply.why]}
							<p
								class="mt-2 flex gap-2 border-l-2 border-line-strong pl-3 text-sm text-ink-muted"
								data-testid="fallback-note"
							>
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
						{#if t.reply.hiddenMature && i === turns.length - 1 && turns[i - 1]?.role === 'user'}
							<div class="mt-4">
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

		{#if unsaved}
			<p class="text-sm text-ink-muted" role="status" data-testid="unsaved-note">
				This answer could not be saved to your chats right now. It stays here until you leave the
				page.
			</p>
		{/if}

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
			class="composer sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 grid gap-2 border-t border-line bg-canvas/95 px-4 pt-3 pb-3 backdrop-blur-sm lg:bottom-0"
			onsubmit={(e) => {
				e.preventDefault();
				void send(text);
			}}
		>
			<label for="ask-input" class="sr-only">Ask for a movie</label>
			<div
				class="flex items-end gap-2 rounded-xl border border-line-strong bg-surface p-2 focus-within:border-ink"
			>
				<textarea
					id="ask-input"
					bind:this={input}
					bind:value={text}
					rows="1"
					maxlength="500"
					enterkeyhint="send"
					autocomplete="off"
					placeholder="English or Taglish, for example: gusto ko ng kilig na movie"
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
						{signedIn ? 'New chat' : 'Start over'}
					</button>
				{/if}
			</div>
		</form>
	</div>
</div>
