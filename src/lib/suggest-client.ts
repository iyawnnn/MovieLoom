// Browser side of the suggestion box: debounce, cancel superseded requests, remember recent answers.
export interface SuggestItem {
	kind: 'film' | 'person' | 'series' | 'franchise';
	id: string;
	label: string;
	detail: string;
	href: string;
	/** A film's poster thumbnail, when it has one. */
	thumb?: string | null;
}

export class SuggestClient {
	#cache = new Map<string, SuggestItem[]>();
	#timer: ReturnType<typeof setTimeout> | undefined;
	#abort: AbortController | undefined;
	#seq = 0;
	#pending: ((v: null) => void) | undefined;
	constructor(
		private fetchFn: typeof fetch,
		private delay = 160,
		private maxCache = 30
	) {}

	cancel() {
		clearTimeout(this.#timer);
		this.#abort?.abort();
		this.#seq++;
		this.#pending?.(null); // a debounced call that never fires must still settle
		this.#pending = undefined;
	}

	/** Resolves with the suggestions, or null when a newer call (or cancel) made this one obsolete. */
	query(q: string): Promise<SuggestItem[] | null> {
		const key = q.trim().toLowerCase();
		this.cancel();
		const seq = this.#seq;
		const hit = this.#cache.get(key);
		if (hit) return Promise.resolve(hit);
		return new Promise((resolve) => {
			this.#pending = resolve;
			this.#timer = setTimeout(() => void this.#run(key, seq, resolve), this.delay);
		});
	}

	async #run(key: string, seq: number, resolve: (v: SuggestItem[] | null) => void) {
		this.#pending = undefined;
		this.#abort = new AbortController();
		try {
			const res = await this.fetchFn(`/api/suggest?q=${encodeURIComponent(key)}`, {
				signal: this.#abort.signal
			});
			if (!res.ok) return resolve(seq === this.#seq ? [] : null);
			const data = (await res.json()) as SuggestItem[];
			if (seq !== this.#seq) return resolve(null);
			if (this.#cache.size >= this.maxCache) this.#cache.delete(this.#cache.keys().next().value!);
			this.#cache.set(key, data);
			resolve(data);
		} catch {
			resolve(null); // aborted or offline: the typed text still submits to the full search page
		}
	}
}
