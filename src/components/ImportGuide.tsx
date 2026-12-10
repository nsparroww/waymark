'use client';
// "Import a guide": paste (or open) a guide written elsewhere, see what it becomes, and drop it into the editor.
import { useMemo, useState } from 'react';
import { importGuide, type ImportResult } from '@/lib/importer';

export default function ImportGuide({ hasText, onImport }: { hasText: boolean; onImport: (r: ImportResult) => void }) {
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState('');
  const r = useMemo(() => (raw.trim() ? importGuide(raw) : null), [raw]);

  async function file(f: File | undefined) {
    if (!f) return;
    if (f.size > 2_000_000) return alert('That file is very large. Paste the guide text instead.');
    setRaw(await f.text());
  }

  function use() {
    if (!r) return;
    if (hasText && !confirm('Replace what is in the editor now with the imported guide?')) return;
    onImport(r);
    setOpen(false);
    setRaw('');
  }

  return (
    <>
      <button type="button" className="btn sm" onClick={() => setOpen(true)}>
        ⇪ Import a guide
      </button>
      {open ? (
        <div className="edmodal" role="dialog" aria-modal="true" aria-label="Import a guide" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="edbox impbox">
            <div className="sheet-h">
              <b style={{ fontSize: 18 }}>Import a guide you’ve already written</b>
              <button type="button" className="x" aria-label="Close" onClick={() => setOpen(false)}>
                ×
              </button>
            </div>
            <p className="mute" style={{ margin: 0, fontSize: 14.5 }}>
              Paste a plain-text FAQ, a Reddit post or a Markdown file. Headings become sections, lists become steps readers can tick, and “Note:” or “Missable:” lines become boxes. Only import guides you wrote yourself.
            </p>
            <textarea value={raw} onChange={(e) => setRaw(e.target.value)} rows={10} placeholder={'MISSION 1: THE DOCKS\n\n* Grab the key behind the bait shop\n* Lantern 1/12: roof of the harbor office\n\nMISSABLE: Lantern 2/12 is on the ferry.'} aria-label="Guide text to import" className="embedcode" />
            <label className="small impfile">
              or open a file: <input type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" onChange={(e) => file(e.target.files?.[0])} />
            </label>
            {r ? (
              <>
                <p className="small" role="status" style={{ margin: 0 }}>
                  <b>Found:</b> {r.title ? `“${r.title}”, ` : ''}
                  {r.parts} section{r.parts === 1 ? '' : 's'}, {r.steps} step{r.steps === 1 ? '' : 's'}
                  {r.boxes ? `, ${r.boxes} note${r.boxes === 1 ? '' : 's'}` : ''}. You can fix anything in the editor afterwards.
                </p>
                <pre className="imppre" aria-label="Preview of the imported text">{r.body.slice(0, 1800) + (r.body.length > 1800 ? '\n…' : '')}</pre>
              </>
            ) : null}
            <button type="button" className="btn pri" disabled={!r || !r.body} onClick={use}>
              Use this
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
