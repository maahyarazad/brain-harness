// The catalog's search (the search box above the catalog, spec 003 FR-005): what matches a query, best first.
//
// Matching ignores case, accents and punctuation: "recaman" finds "Recamán's sequence", "reaction diffusion" finds
// "Reaction–diffusion", and "lsystem" finds "L-system". Every word of the query must be found: anywhere in the
// visualization's name or summary, or at the start of a word of its category or id ("fractal" finds every fractal,
// "dla" finds diffusion-limited aggregation). Names that match rank above summaries that match.

/** Lowercase, accents removed, apostrophes dropped, every other mark a space: "Recamán's L–system" → "recamans l system". */
export function normalize(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The words of a query, normalized ("  Game-of  life " → ["game", "of", "life"]). */
export const queryWords = (query) => normalize(query).split(" ").filter(Boolean);

/**
 * How well an entry matches the query's words, lower is better; null when it does not match.
 * 0: the name is the query · 1: the name starts with it · 2: every word starts a word of the name ·
 * 3: every word is in the name · 4: some words are only in the summary, category or id.
 */
export function matchScore(entry, words, categoryName = "") {
  if (!words.length) return 4;
  const name = normalize(entry.name);
  const joined = name.replaceAll(" ", ""); // "l system" → "lsystem"
  const summary = normalize(entry.summary);
  const tags = `${normalize(categoryName)} ${normalize(entry.id)}`.split(" ");
  const inName = (w) => name.includes(w) || joined.includes(w);
  if (!words.every((w) => inName(w) || summary.includes(w) || tags.some((t) => t.startsWith(w)))) return null;
  const phrase = words.join(" ");
  if (name === phrase) return 0;
  if (name.startsWith(phrase)) return 1;
  const nameWords = name.split(" ");
  if (words.every((w) => nameWords.some((n) => n.startsWith(w)))) return 2;
  if (words.every(inName)) return 3;
  return 4;
}

/**
 * The entries that match `query`, best first (ties keep the catalog's order). An empty query matches everything,
 * in the catalog's order.
 * @param {Array<{id: string, name: string, summary: string, category: string}>} entries
 * @param {Array<{id: string, name: string}>} categories
 */
export function searchCatalog(entries, categories, query) {
  const words = queryWords(query);
  if (!words.length) return entries;
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  return entries
    .map((entry, index) => ({ entry, index, score: matchScore(entry, words, categoryName.get(entry.category)) }))
    .filter((m) => m.score !== null)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map((m) => m.entry);
}
