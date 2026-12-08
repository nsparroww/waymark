// LiveSplit .lss files: write one from a guide's splits, and read one back into a :::splits block.
import { fmtT, type SplitRow } from './format';

const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// LiveSplit times look like 01:23:45.6700000
function lt(sec: number | null | undefined): string {
  if (sec == null || !isFinite(sec)) return '';
  const h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60),
    s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${s.toFixed(7).padStart(10, '0')}`;
}
export function parseLt(t: string | null | undefined): number | null {
  if (!t) return null;
  const m = t.trim().match(/^(?:(\d+)\.)?(\d+):(\d+):(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  return (+(m[1] || 0)) * 86400 + +m[2] * 3600 + +m[3] * 60 + +m[4];
}

export function toLss(o: { game: string; category: string; rows: SplitRow[]; best: number[] | null; golds: number[] | null }): string {
  // Prefer the reader's own PB; fall back to the guide's times
  const pb = o.rows.map((r, i) => o.best?.[i] ?? r.pb);
  const segs = o.rows
    .map((r, i) => {
      const p = pb[i],
        g = o.golds?.[i];
      return `    <Segment>
      <Name>${x(r.name)}</Name>
      <Icon />
      <SplitTimes>
        <SplitTime name="Personal Best">${p != null ? `
          <RealTime>${lt(p)}</RealTime>
        ` : ''}</SplitTime>
      </SplitTimes>
      <BestSegmentTime>${g != null ? `
        <RealTime>${lt(g)}</RealTime>
      ` : ''}</BestSegmentTime>
      <SegmentHistory />
    </Segment>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<Run version="1.7.0">
  <GameIcon />
  <GameName>${x(o.game)}</GameName>
  <CategoryName>${x(o.category)}</CategoryName>
  <Metadata>
    <Run id="" />
    <Platform usesEmulator="False"></Platform>
    <Region></Region>
    <Variables />
  </Metadata>
  <Offset>00:00:00</Offset>
  <AttemptCount>0</AttemptCount>
  <AttemptHistory />
  <Segments>
${segs}
  </Segments>
  <AutoSplitterSettings />
</Run>
`;
}

// Turns an .lss file into guide markup. Uses the Personal Best real time, else game time.
export function lssToSplits(xml: string): { block: string; count: number } | null {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) return null;
  const segs = Array.from(doc.querySelectorAll('Segments > Segment'));
  if (!segs.length) return null;
  const cat = doc.querySelector('Run > CategoryName')?.textContent?.trim() || 'Splits';
  const lines = segs.map((s) => {
    const name = (s.querySelector('Name')?.textContent || 'Segment').trim().replace(/^-/, '').replace(/[{}]/g, '').replace(/\|/g, '/');
    const pbEl = Array.from(s.querySelectorAll('SplitTimes > SplitTime')).find((e) => e.getAttribute('name') === 'Personal Best');
    const t = parseLt(pbEl?.querySelector('RealTime')?.textContent) ?? parseLt(pbEl?.querySelector('GameTime')?.textContent);
    return t != null ? `${name} | ${fmtT(t)}` : name;
  });
  return { block: `:::splits ${cat}\n${lines.join('\n')}\n:::`, count: segs.length };
}
