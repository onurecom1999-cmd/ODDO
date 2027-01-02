import type { Point } from '../gps';

// map: the route on the street map · clean: numbers and route on a transparent background (a sticker for a story) ·
// photo: the run's own photo, darkened, with the numbers centred on it ·
// mix: the whole map at 50 % over the photo (without a photo: see-through, so a photo can go under it in the story).
export type RunStyle = 'map' | 'clean' | 'photo' | 'mix';
export type Stat = { label: string; value: string; unit: string };
export type RunShareData = {
  route: Point[];      // already without start and end (hideEnds)
  kicker: string;      // e.g. "LAUFEN · SA., 2. JAN."
  stats: Stat[];       // distance (if any), pace or speed, time, kcal
  img?: string;
  host: string;
};
export const SW = 1080, SH = 1920;

// The centred look (photo, transparent): one row per number, the route below, then the ODDO mark.
export const ROW = 190;
export const centreTop = (rows: number) => 420 + ((4 - rows) * ROW) / 2;
export const ROUTE_BOX_CENTRED = { x: 330, y: 1250, w: 420, h: 180 };
export const LOGO_TOP = 1490;
