export type StoredPerson = {
  id: string;
  name: string;
};

export type StoredAsset = {
  id: string;
  /** Local capture time, ISO-ish (e.g. 2026-07-14T18:32:00). */
  takenAt: string;
  favorite: boolean;
  make?: string;
  model?: string;
  city?: string;
  country?: string;
  lat?: number;
  lon?: number;
  people: StoredPerson[];
};

export type NumberStat = {
  label: string;
  value: string;
  hint?: string;
};

export type MonthBar = {
  label: string;
  value: number;
};

export type PersonStat = {
  id: string;
  name: string;
  count: number;
  thumb: string;
};

export type PlacePoint = {
  lat: number;
  lon: number;
  count: number;
  name?: string;
  country?: string;
};

export type PlaceEntry = {
  name: string;
  country?: string;
  count: number;
  home?: boolean;
  lat?: number;
  lon?: number;
};

export type SemanticBucket = {
  slug: string;
  label: string;
  query: string;
  coherence: number;
  count: number;
  assetIds: string[];
};

export type Milestone = {
  label: string;
  value: string;
  detail?: string;
  assetId?: string;
};

export type HiddenSet = {
  assetIds: string[];
  personIds: string[];
};

export type Card =
  | {
      kind: 'cover';
      year: number;
      title: string;
      subtitle: string;
      assetId?: string;
    }
  | {
      kind: 'numbers';
      title: string;
      subtitle?: string;
      stats: NumberStat[];
    }
  | {
      kind: 'bars';
      title: string;
      subtitle?: string;
      data: MonthBar[];
      highlight: number;
    }
  | {
      kind: 'people';
      title: string;
      subtitle?: string;
      people: PersonStat[];
    }
  | {
      kind: 'milestones';
      title: string;
      subtitle?: string;
      items: Milestone[];
    }
  | {
      kind: 'places';
      title: string;
      subtitle: string;
      points: PlacePoint[];
      home?: PlacePoint;
      entries: PlaceEntry[];
      places: number;
      countries: number;
      routeKm: number;
      farthestKm?: number;
      farthestName?: string;
    }
  | {
      kind: 'duo';
      title: string;
      subtitle: string;
      a: PersonStat;
      b: PersonStat;
      count: number;
      firstAt: string;
      lastAt: string;
      assetIds: string[];
    }
  | {
      kind: 'semantic';
      slug: string;
      label: string;
      title: string;
      subtitle: string;
      count: number;
      assetIds: string[];
    }
  | {
      kind: 'image';
      title: string;
      subtitle?: string;
      assetId?: string;
      caption?: string;
    }
  | {
      kind: 'closing';
      year: number;
      title: string;
      subtitle: string;
      assetId?: string;
    };

export type RecapStats = {
  total: number;
  favorites: number;
  activeDays: number;
  longestStreak: number;
  people: number;
  topCamera?: string;
};

export type Recap = {
  schema: 1;
  engineVersion: number;
  year: number;
  seed: number;
  generatedAt: string;
  /** Timestamp of the asset index this recap was built from. */
  sourceFetchedAt: string;
  /** Curated asset ids for the "save to album" action. */
  highlights: string[];
  /** Random photos from the year for the ambient background. */
  backdrop: string[];
  stats: RecapStats;
  /** Photos and people the user hid from this year's recap. */
  hidden: HiddenSet;
  cards: Card[];
};
