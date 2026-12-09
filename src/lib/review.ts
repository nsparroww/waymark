import 'server-only';
// "Review my guide": an AI read-through of a guide that tells the writer where it could improve.
// Suggestions only. Nothing here changes the guide; the writer applies fixes themselves.
import Anthropic from '@anthropic-ai/sdk';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GuideType } from './types';

export type ReviewKind = 'typo' | 'grammar' | 'clarity' | 'missing' | 'structure' | 'accuracy' | 'style';
export type ReviewIssue = {
  kind: ReviewKind;
  severity: 'high' | 'medium' | 'low';
  /** the section heading the issue sits under, or "Whole guide" */
  where: string;
  /** exact text copied from the guide, or "" when the issue is about something missing */
  quote: string;
  problem: string;
  suggestion: string;
  /** exact text to put in place of quote, or "" when it is not a simple swap */
  replacement: string;
};
export type Review = { summary: string; strengths: string[]; issues: ReviewIssue[] };

/** Longest guide body sent for review (about 75k tokens). */
export const MAX_REVIEW_CHARS = 300_000;

const MODEL = process.env.REVIEW_MODEL || 'claude-opus-5-5';

const KIND_FOCUS: Partial<Record<GuideType, string>> = {
  speedrun: `This is a SPEEDRUN guide. Judge it as a route a runner follows at speed:
- The :::run card should name the category, platform, game version and timing method, and ideally a PB and leaderboard link.
- :::splits should line up with the route's sections, in the same order.
- Each :::trick should say its difficulty, how to do it precisely (inputs, timing, landmarks) and ideally a backup for when it fails.
- Steps should be short and in route order. Flag any step a runner could misread mid-run.
Do not ask for collectibles, 100% checklists or trophy tracking: those do not belong in a speedrun guide.`,
  complete: `This is a 100% COMPLETION guide. Judge it as something a player ticks through to finish everything:
- Missable items, trophies and points of no return must be called out before the player reaches them.
- Collectible counts per area should be stated and should add up.
- Each collectible step should say where it is precisely enough to find without a video.
Do not ask for speedrun splits or tricks.`,
  collect: `This is a COLLECTIBLES guide. Each item should have a precise location, the area totals should be stated and add up, and missables should be flagged early. Do not ask for speedrun splits or tricks.`,
  story: `This is a STORY walkthrough. It should say which choices matter, flag missable moments before they happen, and keep spoilers out of headings.`,
  boss: `This is a BOSS guide. Each fight should cover recommended level and gear, the attack patterns, and how to punish or avoid each one.`,
  lore: `This is a LORE guide. Claims should be labelled canon, inferred or theory, and sources named where possible.`,
};

const SYSTEM = `You are an experienced video game guide editor reviewing a guide on HundroRun, a GameFAQs-style walkthrough site. A writer pressed "Review my guide" and wants honest, specific notes on where the guide could improve.

Look for, in this order of importance:
1. Wrong or confusing directions: steps a player could misread, vague locations ("go over there"), steps in an order that does not work.
2. Missing information a player needs: requirements, warnings, missables, controls, counts.
3. Structure: sections that are too long or out of order, headings that do not say what is in them, a missing intro.
4. Spelling and grammar mistakes.
5. Style: wordy or inconsistent wording. Only the worthwhile ones.

The guide uses its own markup. It is not a mistake, and you must never flag it or quote it as a typo:
- "# ", "## ", "### " start headings. "- [ ] " starts a step the reader ticks off; "- [ ] ?" marks an optional step.
- @entry(key), @pin(...), @tag(...) link to compendium entries, map pins and tags. ![...](img:id) is a picture.
- Blocks start with a line like ":::run", ":::splits", ":::trick Name", ":::key", ":::note" and end with ":::".
- Lines like "Difficulty: hard", "Video: url", "Backup: ...", "Category: Any%" inside blocks are fields.
Game names, character names, places and gaming slang are not typos when they are spelled consistently.

Rules for each issue:
- "quote" is text copied EXACTLY from the guide, character for character, short enough to find (one line or less). Use "" if the issue is about something missing.
- "replacement" is the exact text that should replace "quote" when the fix is a simple swap such as a typo. Otherwise "".
- "where" is the heading of the section the issue is in, or "Whole guide".
- "problem" says what is wrong in one sentence. "suggestion" says what to do about it, concretely, in one or two sentences.
- Do not invent facts about the game. If you think something is wrong but are not sure, say so in the suggestion ("check whether...").
- Report at most 40 issues, most important first. Do not repeat the same typo for every occurrence: report it once and say it repeats.

"summary" is two or three friendly sentences on the guide overall, addressed to the writer as "you". "strengths" lists up to three things the guide does well. Write in plain, warm English.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'strengths', 'issues'],
  properties: {
    summary: { type: 'string' },
    strengths: { type: 'array', items: { type: 'string' } },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'severity', 'where', 'quote', 'problem', 'suggestion', 'replacement'],
        properties: {
          kind: { type: 'string', enum: ['typo', 'grammar', 'clarity', 'missing', 'structure', 'accuracy', 'style'] },
          severity: { type: 'string', enum: ['high', 'medium', 'low'] },
          where: { type: 'string' },
          quote: { type: 'string' },
          problem: { type: 'string' },
          suggestion: { type: 'string' },
          replacement: { type: 'string' },
        },
      },
    },
  },
};

export class ReviewError extends Error {}

/** AI review is for paying members (and admins). False until migration 20261209000500 has run, except for admins. */
export async function canReview(sb: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await sb.from('profiles').select('is_admin, is_paid').eq('id', userId).maybeSingle();
  if (error) {
    const { data: p } = await sb.from('profiles').select('is_admin').eq('id', userId).maybeSingle();
    return !!p?.is_admin;
  }
  return !!(data?.is_paid || data?.is_admin);
}

export async function reviewGuide(input: { title: string; type: string; gameName: string; body: string }): Promise<Review> {
  if (!process.env.ANTHROPIC_API_KEY) throw new ReviewError('AI review is not switched on for the site yet.');
  const client = new Anthropic();
  const focus = KIND_FOCUS[input.type as GuideType] || '';
  const user = `Game: ${input.gameName}\nGuide title: ${input.title}\nGuide type: ${input.type}\n\n${focus}\n\nHere is the guide, between the markers.\n<<<GUIDE\n${input.body}\nGUIDE>>>`;
  let msg;
  try {
    msg = await client.beta.messages
      .stream({
        model: MODEL,
        max_tokens: 32000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
        system: SYSTEM,
        messages: [{ role: 'user', content: user }],
      })
      .finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new ReviewError('The AI review key is not valid. The site owner needs to check it.');
    if (e instanceof Anthropic.RateLimitError) throw new ReviewError('The reviewer is busy right now. Try again in a minute.');
    if (e instanceof Anthropic.APIError) throw new ReviewError(`The reviewer could not run (error ${e.status ?? 'unknown'}). Try again in a minute.`);
    throw e;
  }
  if (msg.stop_reason === 'refusal') throw new ReviewError('The reviewer declined to review this guide.');
  if (msg.stop_reason === 'max_tokens') throw new ReviewError('The review ran too long. Try again, or review a shorter guide.');
  const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  try {
    const r = JSON.parse(text) as Review;
    return { summary: String(r.summary || ''), strengths: (r.strengths || []).slice(0, 3), issues: (r.issues || []).slice(0, 40) };
  } catch {
    throw new ReviewError('The review came back garbled. Try again.');
  }
}
