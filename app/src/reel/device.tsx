// Phone app: the cutter runs in a small web view (the same code as the web app), reading the clips
// straight from the app's files, and hands the finished MP4 back in pieces.
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { Image, View } from 'react-native';
import { SITE } from '../site';
import { WebView as RNWebView, WebViewMessageEvent } from 'react-native-webview';

// The class component's types do not match React 19's JSX types; the props below are checked by hand against the docs.
const WebView = RNWebView as any;
import { ENGINE_HTML } from './engineHtml';
import { trackUrl } from './music';
import type { ClipInfo, ReelMedia, ReelResult, ReelSpec } from './types';

export const musicUrl = (id: string) => trackUrl(id, false);

export async function pickMedia(max = 10): Promise<ReelMedia[]> {
  try {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos', 'images'], allowsMultipleSelection: true, selectionLimit: max, orderedSelection: true, quality: 1 });
    if (res.canceled) return [];
    return res.assets.map(a => (a.type === 'video' ? { uri: a.uri, kind: 'video' as const, seconds: (a.duration ?? 0) / 1000 } : { uri: a.uri, kind: 'image' as const }));
  } catch {
    return [];
  }
}

export const fromStored = (uri: string): ReelMedia => ({ uri, kind: 'image' });

// The app's own folder (cache and documents), which the web view may read.
const root = () => {
  const a = Paths.cache.uri, b = Paths.document.uri;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(0, a.lastIndexOf('/', i) + 1);
};

function htmlFile(name: string, html: string) {
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  f.writeSync(html);
  return f.uri;
}

const viewProps = {
  originWhitelist: ['*'], javaScriptEnabled: true, allowFileAccess: true, allowFileAccessFromFileURLs: true, allowUniversalAccessFromFileURLs: true,
  mediaPlaybackRequiresUserAction: false, allowsInlineMediaPlayback: true, scrollEnabled: false, bounces: false,
};

export function ReelRenderer({ spec, media, width, onProgress, onDone, onError }: {
  spec: ReelSpec; media: ReelMedia[]; width: number;
  onProgress: (p: number) => void; onDone: (r: ReelResult) => void; onError: (e: string) => void;
}) {
  const view = useRef<any>(null);
  const out = useRef<File | null>(null);
  const started = useRef(false);
  const uri = useMemo(() => htmlFile('oddo-reel.html', ENGINE_HTML), []);
  const height = Math.round((width * spec.h) / spec.w);
  const onMessage = async (e: WebViewMessageEvent) => {
    let m: any;
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.type === 'ready' && !started.current) {
      started.current = true;
      view.current?.injectJavaScript(`window.oddoReel(${JSON.stringify(spec)}, ${JSON.stringify(media)}); true;`);
    } else if (m.type === 'progress') onProgress(m.p);
    else if (m.type === 'start') {
      const f = new File(Paths.cache, `oddo-reel-${Date.now()}.${m.ext}`);
      f.create();
      out.current = f;
    } else if (m.type === 'chunk' && out.current) {
      try { await out.current.write(m.data, { encoding: 'base64', append: true }); view.current?.injectJavaScript('window.oddoNext && window.oddoNext(); true;'); }
      catch (err) { onError(String(err)); }
    } else if (m.type === 'done' && out.current) onDone({ uri: out.current.uri, mime: m.mime, ext: m.ext });
    else if (m.type === 'error') onError(m.msg);
  };
  return (
    <View style={{ width, height, alignSelf: 'center', borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' }}>
      <WebView ref={view} source={{ uri }} allowingReadAccessToURL={root()} onMessage={onMessage} style={{ backgroundColor: '#000' }} {...viewProps}
        onError={() => onError('webview')} />
    </View>
  );
}

// The live preview and the clip check, in a visible web view running the same engine as the web app.
export type StageHandle = { play: (spec: ReelSpec, media: ReelMedia[]) => void; stop: () => void; analyze: (media: ReelMedia[], onProgress?: (p: number) => void) => Promise<ClipInfo[]> };
export const ReelStage = forwardRef<StageHandle, { width: number; sound: boolean }>(function ReelStage({ width, sound }, ref) {
  const view = useRef<any>(null);
  const ready = useRef(false);
  const queue = useRef<string[]>([]);
  const waiting = useRef<{ ok: (x: ClipInfo[]) => void; bad: (e: Error) => void; prog?: (p: number) => void } | null>(null);
  const uri = useMemo(() => htmlFile('oddo-reel-stage.html', ENGINE_HTML), []);
  const run = (js: string) => { if (ready.current) view.current?.injectJavaScript(`${js}; true;`); else queue.current.push(js); };
  useEffect(() => { run(`window.oddoSound && window.oddoSound(${sound ? 'true' : 'false'})`); }, [sound]); // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(ref, () => ({
    play: (spec, media) => run(`window.oddoPreview(${JSON.stringify(spec)}, ${JSON.stringify(media)})`),
    stop: () => run('window.oddoStop && window.oddoStop()'),
    analyze: (media, onProgress) => new Promise<ClipInfo[]>((ok, bad) => { waiting.current = { ok, bad, prog: onProgress }; run(`window.oddoAnalyze(${JSON.stringify(media)})`); }),
  }), []);
  const onMessage = (e: WebViewMessageEvent) => {
    let m: any;
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.type === 'ready') { ready.current = true; const q = queue.current; queue.current = []; q.forEach(js => view.current?.injectJavaScript(`${js}; true;`)); }
    else if (m.type === 'aprogress') waiting.current?.prog?.(m.p);
    else if (m.type === 'analyzed') { const w = waiting.current; waiting.current = null; if (m.infos) w?.ok(m.infos); else w?.bad(new Error(m.msg || 'analyze')); }
  };
  return (
    <View style={{ width, height: Math.round((width * 16) / 9), alignSelf: 'center', borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' }}>
      <WebView ref={view} source={{ uri }} allowingReadAccessToURL={root()} onMessage={onMessage} style={{ backgroundColor: '#000' }} {...viewProps} />
    </View>
  );
});

export function ReelPlayer({ uri, width }: { uri: string; width: number }) {
  const page = useMemo(() => htmlFile('oddo-reel-play.html',
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#000;height:100%}video{width:100%;height:100%;object-fit:cover}</style></head><body><video src="${uri}" autoplay loop playsinline controls></video></body></html>`), [uri]);
  return (
    <View style={{ width, height: Math.round((width * 16) / 9), alignSelf: 'center', borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' }}>
      <WebView source={{ uri: page }} allowingReadAccessToURL={root()} style={{ backgroundColor: '#000' }} {...viewProps} />
    </View>
  );
}

// The phone's share sheet: Instagram, TikTok, WhatsApp, or "Save video".
export async function shareReel(r: ReelResult, _name?: string, _text?: string): Promise<'shared' | 'saved' | 'cancelled'> {
  if (!(await Sharing.isAvailableAsync())) return 'cancelled';
  await Sharing.shareAsync(r.uri, { mimeType: r.mime.split(';')[0], UTI: r.ext === 'mp4' ? 'public.mpeg-4' : undefined });
  return 'shared';
}

export function saveReel(_r?: ReelResult, _name?: string) {}
export const canSave = false;

// The phone app shows the sample reel's still picture in the tile; the editor plays it live.
export function TilePreview({ id }: { id: string; style?: object }) {
  return <Image source={{ uri: `${SITE}/app/reels/${id}.jpg` }} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode="cover" />;
}
export const sampleUrl = (path: string) => `${SITE}${path}`;
