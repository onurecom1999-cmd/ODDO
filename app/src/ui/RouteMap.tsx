import { useState } from 'react';
import { Image, Platform, Text, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import type { Point } from '../gps';
import { colors, fonts } from '../theme';

// Street map tiles: OpenStreetMap data in CARTO's dark style. Since autumn 2026 CARTO serves tiles only with a
// (free) key from carto.com/basemaps/apikey, set as EXPO_PUBLIC_CARTO_KEY; without one it draws "API KEY REQUIRED"
// over every tile, so then no tiles are loaded and the route sits on the plain dark background.
// Another provider can be set with EXPO_PUBLIC_MAP_TILES, e.g. https://api.maptiler.com/maps/dataviz-dark/{z}/{x}/{y}@2x.png?key=…
const CARTO_KEY = process.env.EXPO_PUBLIC_CARTO_KEY || '';
const SOURCES = process.env.EXPO_PUBLIC_MAP_TILES ? [process.env.EXPO_PUBLIC_MAP_TILES]
  : CARTO_KEY ? [
    `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png?key=${CARTO_KEY}`,
    // The address in CARTO's current docs; used if the first one fails.
    `https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=${CARTO_KEY}`,
  ] : [];
// Moves on to the next address after a few failed tiles (one failed tile can just be the network).
let source = 0, failed = 0;
// The phone apps send no web address; a key limited to the app checks these headers instead.
const HEADERS: Record<string, string> | undefined = Platform.OS === 'ios' ? { 'X-Ios-Bundle-Identifier': 'app.oddo.coach' } : Platform.OS === 'android' ? { 'X-Android-Package': 'app.oddo.coach' } : undefined;
const CREDIT = process.env.EXPO_PUBLIC_MAP_CREDIT || '© OpenStreetMap © CARTO';
const T = 256;

// Web Mercator: degrees to pixels in a world that is 256 px wide at zoom 0.
export const px = (lo: number) => ((lo + 180) / 360) * T;
export const py = (la: number) => { const s = Math.sin((Math.max(-85, Math.min(85, la)) * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * T; };
const url = (z: number, x: number, y: number): string => SOURCES[source].replace('{s}', 'abcd'[(x + y) % 4]).replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));

// For share images: the tile address, or null when no map source is set up.
export const tileUrl = (z: number, x: number, y: number) => (SOURCES.length ? url(z, x, y) : null);
export const TILE_CREDIT = CREDIT;

// The route on a street map, zoomed to fit; the last point is where you are now.
// `here` (live) is the latest position even when it was too rough for the route; `accuracy` in metres draws a halo.
// `center` + `zoom` place the map while there is no route and no position yet (nothing is drawn on it).
export function RouteMap({ points, height = 160, live, here, accuracy, round = 16, center, zoom }: { points: Point[]; height?: number; live?: boolean; here?: Point | null; accuracy?: number | null; round?: number; center?: Point | null; zoom?: number }) {
  const [W, setW] = useState(0);
  const [, redraw] = useState(0);
  const H = height, pad = 28;
  const all = here ? [...points, here] : points;
  const frame = all.length ? all : center ? [center] : [];
  const xs = frame.map(p => px(p[1])), ys = frame.map(p => py(p[0]));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const fit = Math.min((W - 2 * pad) / Math.max(x1 - x0, 1e-9), (H - 2 * pad) / Math.max(y1 - y0, 1e-9));
  const z = !all.length && center ? Math.max(2, Math.min(zoom ?? 15, 17)) : Math.max(3, Math.min(Math.floor(Math.log2(fit)), all.length < 2 ? 16 : 17));
  const k = 2 ** z;
  const left = ((x0 + x1) / 2) * k - W / 2, top = ((y0 + y1) / 2) * k - H / 2;
  const tiles: { x: number; y: number; key: string }[] = [];
  if (W > 0 && frame.length && SOURCES.length > 0) {
    for (let tx = Math.floor(left / T); tx <= Math.floor((left + W) / T); tx++) {
      for (let ty = Math.max(0, Math.floor(top / T)); ty <= Math.min(k - 1, Math.floor((top + H) / T)); ty++) tiles.push({ x: tx, y: ty, key: `${z}/${tx}/${ty}` });
    }
  }
  const pts = points.map((_, i) => `${(xs[i] * k - left).toFixed(1)},${(ys[i] * k - top).toFixed(1)}`);
  const at = (i: number) => ({ cx: xs[i] * k - left, cy: ys[i] * k - top });
  const last = all.length - 1;
  // Metres per pixel at this zoom and latitude, for the accuracy halo.
  const mpp = all.length ? (156543.03 * Math.cos((all[last][0] * Math.PI) / 180)) / k : 1;
  return (
    <View testID="route-map" onLayout={e => setW(Math.round(e.nativeEvent.layout.width))} style={{ height: H, borderRadius: round, overflow: 'hidden', backgroundColor: '#1b1b19' }}>
      {tiles.map(t => (
        <Image key={`${source}/${t.key}`} source={{ uri: url(z, ((t.x % k) + k) % k, t.y), headers: HEADERS }} onError={() => { if (source < SOURCES.length - 1 && ++failed >= 3) { source++; failed = 0; redraw(n => n + 1); } }} style={{ position: 'absolute', left: t.x * T - left, top: t.y * T - top, width: T, height: T }} />
      ))}
      {W > 0 && all.length ? (
        <Svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0 }}>
          {points.length > 1 ? <Polyline points={pts.join(' ')} fill="none" stroke={colors.accent} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" /> : null}
          {points.length > 1 ? <Circle {...at(0)} r={5} fill={colors.ink} stroke={colors.accent} strokeWidth={2} /> : null}
          {live && accuracy ? <Circle {...at(last)} r={Math.max(14, Math.min(H, accuracy / mpp))} fill={colors.accent} opacity={0.14} stroke={colors.accent} strokeOpacity={0.35} strokeWidth={1} /> : null}
          {live ? <Circle {...at(last)} r={13} fill={colors.accent} opacity={0.25} /> : null}
          <Circle {...at(last)} r={live ? 7 : 5} fill={colors.accent} stroke={colors.ink} strokeWidth={2} />
        </Svg>
      ) : null}
      {SOURCES.length ? <Text style={{ position: 'absolute', right: 6, bottom: 4, fontSize: 9, fontFamily: fonts.medium, color: 'rgba(255,255,255,0.55)' }}>{CREDIT}</Text> : null}
    </View>
  );
}
