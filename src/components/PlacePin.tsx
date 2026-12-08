'use client';
// Full-screen "tap where it is" picker for one compendium entry, and the save that goes with it.
// place_compendium_entry lets anyone pin an entry that has no spot yet, and only its creator move it.
import { useState } from 'react';
import MapView, { type GameMap, type MapPin } from '@/components/MapView';
import { supabaseBrowser } from '@/lib/supabase/client';

export type Spot = { x: number; y: number };

export async function savePin(entryId: string, spot: Spot | null): Promise<string> {
  const clean = spot ? { x: Math.min(1, Math.max(0, spot.x)), y: Math.min(1, Math.max(0, spot.y)) } : null;
  const { data, error } = await supabaseBrowser().rpc('place_compendium_entry', { p_entry: entryId, p_x: clean?.x ?? null, p_y: clean?.y ?? null });
  if (error) return error.message;
  if (!data) return 'This entry is already on the map. Only the person who added it can move it.';
  return '';
}

export default function PlacePin({ map, name, start, pins = [], onPick, onClose }: { map: GameMap; name: string; start?: Spot | null; pins?: MapPin[]; onPick: (s: Spot) => void; onClose: () => void }) {
  const [spot, setSpot] = useState<Spot | null>(start ?? null);
  return (
    <div className="mappick" role="dialog" aria-label={`Place ${name} on the map`}>
      <div className="mappick-h">
        <b>
          {spot ? 'Placed. Tap again to move it.' : `Tap where ${name || 'it'} is`}
          <small className="mappick-tip">Tap an existing pin to put it in the same spot.</small>
        </b>
        <button type="button" className="x" onClick={onClose} aria-label="Cancel">
          ×
        </button>
      </div>
      <MapView map={map} pins={pins} onPlace={(x, y) => setSpot({ x, y })} placed={spot} />
      <div className="mappick-f">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn pri" disabled={!spot} onClick={() => spot && onPick(spot)}>
          Use this spot
        </button>
      </div>
    </div>
  );
}
