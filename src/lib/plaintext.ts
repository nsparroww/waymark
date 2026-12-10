// A guide as plain Markdown, for AI crawlers and answer engines (ChatGPT, Claude, Perplexity…)
// that read text more reliably than the interactive page. Linked from llms.txt and from each guide's <head>.
import { TYPES } from './format';
import type { EntryInfo, GuideType } from './types';
import { guidePath } from '@/lib/guide-url';

const BOX: Record<string, string> = { key: 'Key', tip: 'Tip', warn: 'Warning', warning: 'Warning', note: 'Note', missable: 'Missable', run: 'Run', trick: 'Trick' };

/** "(Vehicles 3/53, at Jason's house)" after a step that links a collectible */
function entryNote(e: EntryInfo | undefined): string {
  if (!e) return '';
  const what = [e.category?.trim() || e.sectionName, e.count].filter(Boolean).join(' ');
  const where = e.location?.trim();
  return what || where ? ` (${[what, where ? `location: ${where}` : ''].filter(Boolean).join('; ')})` : '';
}

/**
 * The guide body without the editor's shorthand: @entry(…) links become the item's category, number and
 * location, tick boxes become list items, ::: boxes become bold labels, and headings drop one level
 * so the guide title stays the only top heading.
 */
export function plainBody(body: string, entries: Record<string, EntryInfo> = {}): string {
  const out: string[] = [];
  for (const raw of String(body || '').split(/\r?\n/)) {
    const t = raw.trim();
    const box = t.match(/^:::(\w+)\s*(.*)$/);
    if (box) {
      const name = BOX[box[1].toLowerCase()] || box[1][0].toUpperCase() + box[1].slice(1);
      out.push('', `**${name}${box[2] ? `: ${box[2].trim()}` : ''}**`);
      continue;
    }
    if (/^:::\s*$/.test(t)) {
      out.push('');
      continue;
    }
    const notes = [...raw.matchAll(/@entry\(([^)]*)\)/g)].map((m) => entryNote(entries[m[1].trim()])).join('');
    out.push(
      (raw
        .replace(/@(entry|pin|tag)\([^)]*\)/g, '')
        .replace(/^(#{1,5})\s/, '#$1 ')
        .replace(/^(\s*)[-*] \[[ x]\]\s*/i, '$1- ')
        .replace(/[ \t]+$/, '') + notes),
    );
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export type PlainGuide = { id: string; title: string; type: string; summary?: string | null; body: string; updated_at?: string | null; game: { id: string; name: string } | null; author: string | null };

export function guideMarkdown(g: PlainGuide, site: string, entries: Record<string, EntryInfo> = {}): string {
  const url = `${site}${guidePath(g)}`;
  const label = TYPES[g.type as GuideType]?.label || 'Full';
  const head = [
    `# ${g.title}`,
    '',
    `${label} guide${g.game ? ` for ${g.game.name}` : ''}${g.author ? ` by ${g.author}` : ''}, on HundroRun.${g.updated_at ? ` Last updated ${g.updated_at.slice(0, 10)}.` : ''}`,
    `Interactive version with checklist, map and progress tracking: ${url}`,
    ...(g.game ? [`More for this game (collectibles, map, trophies): ${site}/games/${g.game.id}`] : []),
    ...(g.summary?.trim() ? ['', g.summary.trim()] : []),
    '',
    '---',
    '',
  ];
  return head.join('\n') + '\n' + plainBody(g.body, entries) + '\n';
}
