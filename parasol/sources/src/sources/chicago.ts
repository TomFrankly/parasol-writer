/**
 * The Art Institute of Chicago, with no key: https://api.artic.edu/docs/. Only public-domain works
 * with a picture are listed, and those are CC0. With nothing typed it shows the museum's highlights.
 * Its API and its picture server (IIIF) both answer browsers with the CORS header, so it needs no
 * relay. The API asks for at most 60 requests a minute from one address.
 */
import {
  defineSource,
  PAGE,
  type Field,
  type ItemProperty,
  type Query,
  type SourceItem,
} from "../core";

const API = "https://api.artic.edu/api/v1/artworks";
const IIIF = "https://www.artic.edu/iiif/2";
/** IIIF widths: the API's guide asks for 843 for most uses; public-domain works may go to 1686. */
const THUMB_WIDTH = 400;
const IMAGE_WIDTH = 1686;
const BACKUP_WIDTH = 843;

const PROPERTIES: ItemProperty[] = [
  { id: "artist", label: "Artist" },
  { id: "date", label: "Date" },
  { id: "medium", label: "Medium" },
  { id: "type", label: "Type" },
  { id: "place", label: "Place" },
  { id: "credit", label: "Credit line" },
];
const SHOWN = ["artist", "date"];

const TYPES = [
  "painting",
  "print",
  "drawing and watercolor",
  "photograph",
  "textile",
  "sculpture",
];
const typeField: Field = {
  id: "type",
  label: "Type",
  values: TYPES.map((t) => ({
    value: t,
    label: t[0].toUpperCase() + t.slice(1),
  })),
};

export type AicArtwork = {
  id: number;
  title?: string | null;
  image_id?: string | null;
  artist_title?: string | null;
  artist_display?: string | null;
  date_display?: string | null;
  medium_display?: string | null;
  classification_title?: string | null;
  place_of_origin?: string | null;
  credit_line?: string | null;
  is_public_domain?: boolean;
  thumbnail?: { width?: number; height?: number; lqip?: string } | null;
};
const FIELDS = [
  "id",
  "title",
  "image_id",
  "artist_title",
  "artist_display",
  "date_display",
  "medium_display",
  "classification_title",
  "place_of_origin",
  "credit_line",
  "is_public_domain",
  "thumbnail",
];

const iiif = (imageId: string, width: number) =>
  `${IIIF}/${imageId}/full/${width},/0/default.jpg`;

/** An artwork as an item: a small IIIF copy as the thumbnail, a large one as the picture. */
export function aicItem(a: AicArtwork): SourceItem | null {
  if (!a.image_id || a.is_public_domain === false) return null;
  const page = `https://www.artic.edu/artworks/${a.id}`;
  const artist =
    a.artist_title || a.artist_display?.split("\n")[0] || undefined;
  const w = a.thumbnail?.width;
  const h = a.thumbnail?.height;
  return {
    key: String(a.id),
    title: a.title || "Untitled",
    subtitle: [artist, a.date_display].filter(Boolean).join(" · "),
    thumb: iiif(a.image_id, THUMB_WIDTH),
    image: iiif(a.image_id, IMAGE_WIDTH),
    backup: iiif(a.image_id, BACKUP_WIDTH),
    page,
    credit: { text: "Art Institute of Chicago", url: page, license: "CC0" },
    ...(w && h ? { file: { width: w, height: h } } : {}),
    raw: {
      id: a.id,
      title: a.title,
      artist,
      date: a.date_display || undefined,
      medium: a.medium_display || undefined,
      type: a.classification_title || undefined,
      place: a.place_of_origin || undefined,
      credit: a.credit_line || undefined,
    },
  };
}

/** The search for one results page, as the API's query DSL in its `params` (a GET it caches). */
export function aicSearchUrl(q: Query, page: number): string {
  const filter: unknown[] = [
    { term: { is_public_domain: true } },
    { exists: { field: "image_id" } },
  ];
  const text = q.text.trim();
  if (!text || q.collection === "highlights")
    filter.push({ term: { is_boosted: true } });
  const types = q.filters.type ?? [];
  if (types.length)
    filter.push({ terms: { "classification_titles.keyword": types } });
  const params = {
    ...(text ? { q: text } : {}),
    query: { bool: { filter } },
    fields: FIELDS,
    limit: PAGE,
    from: page * PAGE,
  };
  return `${API}/search?params=${encodeURIComponent(JSON.stringify(params))}`;
}

export const chicago = defineSource({
  id: "chicago",
  name: "Art Institute of Chicago",
  short: "Chicago",
  desc: "Public-domain artworks from the museum’s collection, all CC0",
  group: "Art",
  noun: "artwork",
  hint: "Search artworks or artists",
  aspect: 1,
  icon: "lucide:landmark",
  gives: ["pictures"],
  hosts: ["api.artic.edu", "www.artic.edu"],
  browse: true,
  collectionLabel: "Collection",
  properties: PROPERTIES,
  shown: SHOWN,
  async collections() {
    return [
      {
        id: "highlights",
        name: "Highlights",
        browse: true,
        fields: [typeField],
      },
      { id: "all", name: "All artworks", browse: true, fields: [typeField] },
    ];
  },
  async search(q, page, { json }) {
    const r = await json<{ pagination: { total: number }; data: AicArtwork[] }>(
      aicSearchUrl(q, page),
    );
    const items = r.data.flatMap((a): SourceItem[] => {
      const i = aicItem(a);
      return i ? [i] : [];
    });
    // The API pages no further than its 1,000th result.
    const total = Math.min(r.pagination.total, 1000);
    return {
      items,
      more: (page + 1) * PAGE < total,
      total: r.pagination.total,
    };
  },
  async get(key, { json }) {
    const r = await json<{ data: AicArtwork | null }>(
      `${API}/${encodeURIComponent(key)}?fields=${FIELDS.join(",")}`,
      { missing: { data: null } },
    );
    return r.data ? aicItem(r.data) : null;
  },
  explain: (status) =>
    status === 429
      ? new Error(
          "The Art Institute of Chicago is busy. Try again in a minute.",
        )
      : undefined,
});
