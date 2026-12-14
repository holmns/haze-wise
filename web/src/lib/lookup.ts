// Free text -> an activity in hazewise.db. Keyword rules (parse.ts) read the numbers, start time and intensity; the
// text's embedding finds the closest Compendium activity (activities.ts).
import "server-only";
import { keywordMatch, LOOSE_SIMILARITY, matchVector, toInfo } from "./activities";
import { embed } from "./embed";
import { ServiceError } from "./openrouter";
import { parseRules } from "./parse";
import type { ActivityLookup } from "./session";

const KEYWORD_NOTE = "Matched by keyword, since the activity search service is unavailable. Check it's the right activity.";

export async function lookupActivity(text: string): Promise<ActivityLookup> {
  const parsed = parseRules(text);
  let vector: number[];
  try {
    vector = await embed(text);
  } catch (e) {
    // no key, an expired one or an outage: fall back to the database's own keyword index
    if (!(e instanceof ServiceError)) throw e;
    console.error(e);
    const match = keywordMatch(text, parsed.intensity);
    if (!match) return { text, parsed, kind: "not-found", match: null, similarity: 0, note: null };
    return { text, parsed, kind: match.family === "running" ? "run" : "activity", match: toInfo(match), similarity: 0, note: KEYWORD_NOTE };
  }
  const { match, similarity } = matchVector(vector, parsed.intensity);
  if (!match) return { text, parsed, kind: "not-found", match: null, similarity, note: null };
  const note = similarity < LOOSE_SIMILARITY
    ? "This is the closest activity in the database, but not a close one. Check it, or try the sport's common name."
    : null;
  return { text, parsed, kind: match.family === "running" ? "run" : "activity", match: toInfo(match), similarity, note };
}
