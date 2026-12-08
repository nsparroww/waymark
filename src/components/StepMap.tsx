'use client';
// A guide's step pins on the game map, in a pop-up.
import MapView, { type GameMap, type MapPin } from './MapView';

export default function StepMap({ map, pins, focus, isFound, toggleFound, onClose, title }: { title?: string; map: GameMap; pins: MapPin[]; focus?: string | null; isFound?: (id: string) => boolean; toggleFound?: (id: string) => void; onClose: () => void }) {
  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-label="Steps on the map" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox stepmap">
        <div className="sheet-h">
          <b>{title || `Steps on the map · ${pins.length}`}</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <MapView map={map} pins={pins} focus={focus} isFound={isFound} toggleFound={toggleFound} />
      </div>
    </div>
  );
}
