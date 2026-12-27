// Recommendation reasons are built from evidence, and some of it only means something to us ("Tagged with ... on TMDB").
// This keeps the sentences a viewer gets something from ("Like Heat", "More from Mike Nichols") and drops the rest.
const TECHNICAL =
	/\bTMDB\b|\btagged\b|\bkeywords?\b|\bmain genres\b|^(?:genres:|matches your taste|popular and well rated|widely documented|a wildcard|related to)/i;

export const viewerReason = (text: string | null | undefined): string =>
	(text ?? '')
		.split('. ')
		.filter((s) => s.trim() && !TECHNICAL.test(s.trim()))
		.join('. ');
