// YouTube Data API client for CP-05. Every call is paid for in the ledger first; the key never appears in an error.
import type { Video } from '../ingest/trailers';
import type { Ledger } from './ledger';

/** Daily quota (ours or Google's) is used up: the run must stop, not retry. */
export class QuotaStop extends Error {
	constructor(
		message: string,
		readonly kind: 'units' | 'search' = 'units'
	) {
		super(message);
	}
}
export class YouTubeError extends Error {}

type Item = {
	id?: string | { videoId?: string };
	snippet?: { title?: string; channelId?: string; channelTitle?: string };
	status?: { privacyStatus?: string; embeddable?: boolean };
	contentDetails?: { regionRestriction?: { blocked?: string[]; allowed?: string[] } };
};
type Body = { items?: unknown; error?: { errors?: { reason?: string }[] } } | null;

const API = 'https://www.googleapis.com/youtube/v3';
const QUOTA_REASONS = /quotaExceeded|rateLimitExceeded|dailyLimitExceeded/;

export function createYouTube(o: { key: string; fetch: typeof fetch; ledger: Ledger }) {
	async function call(path: string, params: Record<string, string>, kind: 'units' | 'search') {
		if (!(await o.ledger.spend(kind, 1))) throw new QuotaStop('local YouTube budget reached', kind);
		const url = `${API}/${path}?${new URLSearchParams({ ...params, key: o.key })}`;
		let res: Response;
		try {
			res = await o.fetch(url);
		} catch (e) {
			throw new YouTubeError(`${path}: network ${(e as Error).name}`);
		}
		if (res.status === 429) throw new QuotaStop(`${path}: HTTP 429`, kind);
		let body: Body;
		try {
			body = (await res.json()) as Body;
		} catch {
			throw new YouTubeError(`${path}: HTTP ${res.status}, malformed JSON`);
		}
		if (res.status === 403 && body?.error?.errors?.some((e) => QUOTA_REASONS.test(e.reason ?? '')))
			throw new QuotaStop(`${path}: provider quota exceeded`, kind);
		if (!res.ok) throw new YouTubeError(`${path}: HTTP ${res.status}`);
		if (!body || !Array.isArray(body.items)) throw new YouTubeError(`${path}: unexpected shape`);
		return body.items as Item[];
	}

	/** `null` = YouTube did not return the video (deleted or private). Playable = public, embeddable, not blocked in PH. */
	async function videos(ids: string[]): Promise<Record<string, Video | null>> {
		const out: Record<string, Video | null> = {};
		for (let i = 0; i < ids.length; i += 50) {
			const batch = ids.slice(i, i + 50);
			const items = await call(
				'videos',
				{ part: 'snippet,status,contentDetails', id: batch.join(',') },
				'units'
			);
			for (const id of batch) out[id] = null;
			for (const it of items) {
				if (typeof it.id !== 'string') continue;
				const rr = it.contentDetails?.regionRestriction ?? {};
				out[it.id] = {
					title: String(it.snippet?.title ?? ''),
					channelId: String(it.snippet?.channelId ?? ''),
					channelTitle: String(it.snippet?.channelTitle ?? ''),
					playable:
						it.status?.privacyStatus === 'public' &&
						it.status?.embeddable === true &&
						!(rr.blocked ?? []).includes('PH') &&
						!(rr.allowed && !rr.allowed.includes('PH'))
				};
			}
		}
		return out;
	}

	async function search(q: string): Promise<string[]> {
		const items = await call(
			'search',
			{
				part: 'snippet',
				type: 'video',
				maxResults: '10',
				regionCode: 'PH',
				videoEmbeddable: 'true',
				q
			},
			'search'
		);
		return items
			.map((it) => (typeof it.id === 'object' ? it.id.videoId : undefined))
			.filter((v): v is string => typeof v === 'string');
	}
	return { videos, search };
}
