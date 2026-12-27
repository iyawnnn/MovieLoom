/**
 * Which pills of a row fit in `space`, by index; the rest go into the More menu. The row keeps its order and fills from the
 * start, and the current pill always stays, even if it has to be shortened. `more` is the width of the More button.
 */
export function fitPills(
	widths: number[],
	current: number,
	space: number,
	more: number,
	gap: number
): number[] {
	const all = widths.map((_, i) => i);
	const total = (is: number[]) => is.reduce((sum, i) => sum + widths[i] + gap, -gap);
	if (total(all) <= space) return all;
	const room = space - more - gap;
	let shown = widths[current] === undefined ? [] : [current];
	for (const i of all) {
		if (i === current) continue;
		const next = [...shown, i].sort((a, b) => a - b);
		if (total(next) > room) break;
		shown = next;
	}
	return shown;
}
