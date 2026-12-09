import type { GuideSetup } from './setup';

export type GuideType = 'complete' | 'story' | 'lore' | 'speedrun' | 'collect' | 'boss';

export type Pin = { id: string; x: number; y: number; cat: string; label: string; note?: string };

export type MapSpec =
  | { kind: 'builtin'; name: 'hollowmere'; height: number }
  | { kind: 'image'; src: string; height: number };

export type GuideDoc = {
  id: string;
  game_id: string;
  title: string;
  body: string;
  pins: Pin[];
  images: Record<string, string>;
  map: MapSpec | null;
  /** the writer's own setup: section name, markers, tags, pin types, tools (migration 20261209000400) */
  setup?: GuideSetup | null;
};

export type Game = {
  id: string;
  name: string;
  genre: string | null;
  release_year: number | null;
  series?: string | null;
  platforms?: string | null;
  cover_url: string | null;
  art: string | null;
  is_sample: boolean;
};

export type GuideListItem = {
  id: string;
  title: string;
  type: GuideType;
  summary: string;
  like_count: number;
  updated_at: string;
  version: number;
  check_count: number;
  section_count: number;
  pin_count: number;
  has_splits: boolean;
  author_name: string | null;
  author: { username: string } | null;
  game: Pick<Game, 'id' | 'name' | 'art' | 'cover_url'> | null;
};

export type EntryInfo = {
  id: string;
  key: string;
  name: string;
  category: string;
  location: string;
  note: string;
  sectionId: string;
  sectionName: string;
  color: string;
  unverified?: boolean;
  x?: number | null;
  y?: number | null;
  /** the spot came from a guide step's map pin ("guideId|pinId"), not from the item itself */
  pinFrom?: string;
  /** storage path of a picture */
  image?: string | null;
  /** extra facts: style, era, price… */
  details?: Detail[];
  /** trophies only (migration 1500) */
  grade?: Grade | null;
  missable?: boolean;
  secret?: boolean;
  /** hand-set collectible number */
  num?: number | null;
  /** "3/53" once the category or sub-category has a total */
  count?: string;
  nth?: number;
  of?: number;
  /** username of the person who added it */
  by?: string | null;
};
export type Detail = { k: string; v: string };

export type Grade = 'platinum' | 'gold' | 'silver' | 'bronze';
