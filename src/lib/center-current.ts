/** Attachment for a row that swipes sideways: brings the chosen item to the middle, now and whenever `current` changes. */
export const centerCurrent = (current: unknown) => (row: HTMLElement) => {
	void current;
	const item = row.querySelector('[aria-current="true"], [aria-pressed="true"]');
	if (!item) return;
	const [r, i] = [row.getBoundingClientRect(), item.getBoundingClientRect()];
	row.scrollLeft += i.left + i.width / 2 - (r.left + r.width / 2);
};
