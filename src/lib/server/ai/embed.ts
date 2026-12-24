// BGE-M3 embeddings on Workers AI: the document text for a film and the REST call. accountId, token and fetch are injected.
import { createHash } from 'node:crypto';

export const EMBED_MODEL = '@cf/baai/bge-m3';
export const EMBED_DIMS = 1024;
/** Published price is about 1,075 neurons per million input tokens; the API reports no usage, so cost is estimated. */
export const NEURONS_PER_TOKEN = 0.001075;
export const estimateNeurons = (texts: string[]) =>
	Math.ceil(texts.reduce((n, t) => n + Math.ceil(t.length / 3), 0) * NEURONS_PER_TOKEN);

export interface EmbedDoc {
	title: string;
	titleEn?: string | null;
	year: number | null;
	genres: string[];
	countries: string[];
	director?: string | null;
	lead?: string | null;
}

/** Labels and catalog facts first, then the Wikipedia lead. Same shape for every film so queries land near them. */
export function embedText(d: EmbedDoc): string {
	const name = d.titleEn && d.titleEn !== d.title ? `${d.title} (${d.titleEn})` : d.title;
	const facts = [
		d.year ? String(d.year) : null,
		d.countries.slice(0, 2).join(', ') || null,
		d.genres.slice(0, 5).join(', ') || null,
		d.director ? `directed by ${d.director}` : null
	].filter(Boolean);
	const lead = d.lead ? d.lead.slice(0, 700) : '';
	return `${name}. ${facts.join('; ')}. ${lead}`.trim();
}
export const docHash = (text: string) => createHash('md5').update(text).digest('hex');

/** One embedding per input, or throws. Never logs the token. */
export async function embed(
	a: { accountId: string; token: string; fetch: typeof fetch; timeoutMs?: number },
	texts: string[]
): Promise<number[][]> {
	const res = await a.fetch(
		`https://api.cloudflare.com/client/v4/accounts/${a.accountId}/ai/run/${EMBED_MODEL}`,
		{
			method: 'POST',
			headers: { authorization: `Bearer ${a.token}`, 'content-type': 'application/json' },
			body: JSON.stringify({ text: texts }),
			signal: AbortSignal.timeout(a.timeoutMs ?? 10_000)
		}
	);
	if (!res.ok) throw new EmbedError(res.status);
	const j = (await res.json()) as { result?: { data?: number[][] } };
	const data = j.result?.data;
	if (
		!Array.isArray(data) ||
		data.length !== texts.length ||
		data.some((v) => !Array.isArray(v) || v.length !== EMBED_DIMS)
	)
		throw new EmbedError(502);
	return data;
}
export class EmbedError extends Error {
	constructor(readonly status: number) {
		super(`embedding request failed (${status})`);
	}
}
/** pgvector text form. */
export const vectorLiteral = (v: number[]) => `[${v.map((x) => Number(x.toFixed(6))).join(',')}]`;
