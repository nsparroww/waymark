// Grey placeholder shapes shown while a page's data loads (used by loading.tsx files).
export default function Skeleton({ kind }: { kind: 'guide' | 'game' | 'list' }) {
  return (
    <div className="wrap skel" aria-busy="true" aria-label="Loading">
      {kind === 'game' && <div className="sk sk-ban" />}
      <div className="sk sk-h" />
      <div className="sk sk-l" style={{ width: '60%' }} />
      {kind === 'guide' && <div className="sk sk-l" style={{ width: '40%' }} />}
      <div className="sk-rows">
        {Array.from({ length: kind === 'list' ? 8 : 6 }, (_, i) => (
          <div key={i} className="sk sk-row" />
        ))}
      </div>
    </div>
  );
}
