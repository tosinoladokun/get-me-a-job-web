import { anthropic, MODEL } from "@/lib/anthropic";
import { humanizeFinal } from "@/lib/humanize";

/** Hard maximum for the whole letter, greeting and sign-off included. */
export const MAX_LETTER_WORDS = 200;

const MAX_SHORTEN_PASSES = 2;

export function countWords(text: string): number {
  return text.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

async function shortenWithClaude(letter: string, words: number): Promise<string> {
  const message = await anthropic().messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: [
      `You shorten cover letters. The whole letter, greeting and sign-off included, must be ${MAX_LETTER_WORDS} words or fewer. Aim for ${MAX_LETTER_WORDS - 20}.`,
      "Keep the opening hook, the one main story, the link to the company, and the sign-off with contact details.",
      "Cut side examples and repetition first. Never add a fact that isn't in the letter. No em dashes.",
      "Output ONLY the shortened letter.",
    ].join("\n"),
    messages: [{ role: "user", content: `This letter is ${words} words:\n\n${letter}` }],
  });
  if (message.stop_reason !== "end_turn") return "";
  return humanizeFinal(
    message.content.map((block) => (block.type === "text" ? block.text : "")).join(""),
  ).trim();
}

/**
 * Models drift past word limits, so count the words and ask for a shorter
 * version when needed. Returns the shortest version we got: a failed pass
 * must not cost the user their letter, so callers should check wordCount.
 */
export async function enforceWordLimit(
  letter: string,
  shorten: (letter: string, words: number) => Promise<string> = shortenWithClaude,
): Promise<{ text: string; wordCount: number }> {
  let text = letter;
  let wordCount = countWords(text);

  for (let pass = 0; pass < MAX_SHORTEN_PASSES && wordCount > MAX_LETTER_WORDS; pass++) {
    try {
      const shorter = await shorten(text, wordCount);
      const shorterCount = countWords(shorter);
      if (shorterCount > 0 && shorterCount < wordCount) {
        text = shorter;
        wordCount = shorterCount;
      }
    } catch (err) {
      console.error("cover letter shortening failed", err);
      break;
    }
  }
  return { text, wordCount };
}
