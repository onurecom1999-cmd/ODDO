// Phone app: the cutter runs in a small web view (the same code as the web app), reading the clips
// straight from the app's files, and hands the finished MP4 back in pieces.
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef } from 'react';
import { View } from 'react-native';
import { WebView as RNWebView, WebViewMessageEvent } from 'react-native-webview';

// The class component's types do not match React 19's JSX types; the props below are checked by hand against the docs.
const WebView = RNWebView as any;
import { ENGINE_HTML } from './engineHtml';
import type { ReelMedia, ReelResult, ReelSpec } from './types';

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

export function ReelPlayer({ uri, width }: { uri: string; width: number }) {
  const page = useMemo(() => htmlFile('oddo-reel-play.html',
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#000;height:100%}video{width:100%;height:100%;object-fit:cover}</style></head><body><video src="${uri}" autoplay loop muted playsinline controls></video></body></html>`), [uri]);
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
