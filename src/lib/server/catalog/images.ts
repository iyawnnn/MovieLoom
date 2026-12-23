/** Public Blob URL for a cached image key. `base` is BLOB_PUBLIC_URL; without it (or a key) there is no URL. */
export function imageUrl(
	blobKey: string | null | undefined,
	base: string | undefined
): string | null {
	if (!blobKey || !base) return null;
	return `${base.replace(/\/+$/, '')}/${blobKey.replace(/^\/+/, '')}`;
}
