import { artPath, type ArtKind } from '../art/source';

/** Same-origin artwork URL when the film has a stored source for that image, otherwise null (placeholder). */
export const imageUrl = (filmId: string, kind: ArtKind, source: number | null | undefined) =>
	source == null ? null : artPath(filmId, kind);
