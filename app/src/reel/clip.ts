// Frame-exact reading of a video clip for the export: every output frame gets exactly the clip frame at its time.
// Fast path: demux the MP4/MOV (mp4box) and decode it with WebCodecs (H.264, and HEVC where the phone has it), reading
// only the needed part of the file. Fallback: a video element that is seeked to every frame. Both are slower than real
// time on weak phones, but never drop or freeze a frame, which the old real-time recorder did.
// @ts-ignore: mp4box ships without types
import MP4Box from 'mp4box';

export type ClipFrame = { el: CanvasImageSource; w: number; h: number; rot: number };
export type Clip = { w: number; h: number; rot: number; frameAt: (t: number) => Promise<ClipFrame | null>; close: () => void };

const G = globalThis as any;

// The file behind a URI as a Blob (blob:, http(s): and, in the phone app's web view, file:).
function loadBlob(uri: string): Promise<Blob> {
  return fetch(uri).then(r => { if (!r.ok && r.status !== 0) throw new Error('fetch ' + r.status); return r.blob(); }).catch(() => new Promise<Blob>((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('GET', uri); x.responseType = 'blob';
    x.onload = () => (x.response ? ok(x.response) : no(new Error('xhr')));
    x.onerror = () => no(new Error('xhr'));
    x.send();
  }));
}

const rotOf = (m?: number[]) => {
  if (!m || m.length < 4) return 0;
  const a = m[0] | 0, b = m[1] | 0;
  const deg = Math.round((Math.atan2(b, a) * 180) / Math.PI);
  return ((deg % 360) + 360) % 360;
};

// The decoder's setup bytes (avcC / hvcC) as the track stores them.
function description(trak: any): Uint8Array | undefined {
  for (const e of trak.mdia.minf.stbl.stsd.entries) {
    const box = e.avcC || e.hvcC || e.vpcC || e.av1C;
    if (!box) continue;
    const s = new MP4Box.DataStream(undefined, 0, MP4Box.DataStream.BIG_ENDIAN);
    box.write(s);
    return new Uint8Array(s.buffer, 8);
  }
  return undefined;
}

async function openDecoded(uri: string, from: number, to: number): Promise<Clip | null> {
  if (typeof G.VideoDecoder !== 'function' || typeof G.EncodedVideoChunk !== 'function') return null;
  const blob = await loadBlob(uri);
  const file = MP4Box.createFile();
  let info: any = null;
  file.onReady = (i: any) => { info = i; };
  file.onError = () => {};
  // Read boxes until the moov (sample tables) is parsed; jump over mdat, which often comes first in phone clips.
  let pos = 0;
  for (let guard = 0; !info && pos < blob.size && guard < 400; guard++) {
    const end = Math.min(blob.size, pos + 4 * 1024 * 1024);
    const ab: any = await blob.slice(pos, end).arrayBuffer();
    ab.fileStart = pos;
    const next = file.appendBuffer(ab);
    pos = typeof next === 'number' && next > pos ? next : end;
  }
  if (!info) return null;
  const tr = info.videoTracks?.[0];
  if (!tr) return null;
  const trak = file.getTrackById(tr.id);
  const samples: any[] = trak?.samples ?? [];
  if (!samples.length) return null;
  const ts = tr.timescale;
  const cfg: VideoDecoderConfig = { codec: tr.codec.startsWith('vp08') ? 'vp8' : tr.codec, codedWidth: tr.video.width, codedHeight: tr.video.height, description: description(trak) } as VideoDecoderConfig;
  const sup = await VideoDecoder.isConfigSupported(cfg).catch(() => null);
  if (!sup?.supported) return null;

  // Presentation times start at 0 like the video element's currentTime.
  let minCts = Infinity;
  for (const s of samples) if (s.cts < minCts) minCts = s.cts;
  const tOf = (s: any) => (s.cts - minCts) / ts;
  // Start at the last key frame before `from`, stop after the last frame needed.
  let first = 0;
  for (let k = 0; k < samples.length; k++) if (samples[k].is_sync && tOf(samples[k]) <= from + 1e-3) first = k;
  let last = samples.length - 1;
  for (let k = first; k < samples.length; k++) if (tOf(samples[k]) > to + 0.5) { last = k; break; }

  const frames: VideoFrame[] = [];
  let failed: unknown = null, wake: (() => void) | null = null;
  const poke = () => { const w = wake; wake = null; w?.(); };
  const dec = new VideoDecoder({ output: f => { frames.push(f); poke(); }, error: e => { failed = e; poke(); } });
  dec.configure(cfg);
  let k = first, flushed = false, closed = false;
  const feed = async () => {
    // Keep a few frames ahead; hardware decoders on phones have only a small pool of frames.
    while (!closed && k <= last && frames.length < 4 && dec.decodeQueueSize < 6) {
      const s = samples[k++];
      const data = new Uint8Array(await blob.slice(s.offset, s.offset + s.size).arrayBuffer());
      if (closed) return;
      dec.decode(new EncodedVideoChunk({ type: s.is_sync ? 'key' : 'delta', timestamp: Math.round(tOf(s) * 1e6), duration: Math.round((s.duration / ts) * 1e6), data }));
    }
    if (!closed && k > last && !flushed) { flushed = true; dec.flush().then(poke, poke); }
  };
  const rot = rotOf(tr.matrix);
  let cur: VideoFrame | null = null;
  return {
    w: tr.video.width, h: tr.video.height, rot,
    frameAt: async (t: number) => {
      const us = t * 1e6 + 500;
      for (let spin = 0; spin < 2000; spin++) {
        if (failed) throw failed;
        // Drop frames that are already behind t; the newest one at or before t is the picture.
        while (frames.length && frames[0].timestamp <= us) { cur?.close(); cur = frames.shift()!; }
        if (frames.length || (flushed && dec.decodeQueueSize === 0 && k > last)) break;
        const waiting = new Promise<void>(ok => { wake = ok; setTimeout(ok, 50); });
        await feed();
        await waiting;
      }
      const pic = cur ?? frames[0];
      return pic ? { el: pic, w: pic.displayWidth, h: pic.displayHeight, rot } : null;
    },
    close: () => {
      closed = true;
      cur?.close(); cur = null;
      for (const f of frames) f.close();
      frames.length = 0;
      try { dec.close(); } catch {}
    },
  };
}

// Fallback: a muted video element, seeked to each frame.
async function openSeeked(uri: string, from: number): Promise<Clip | null> {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
  v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.appendChild(v);
  v.src = uri; v.load();
  const ok = await new Promise<boolean>(done => {
    const timer = setTimeout(() => done(v.readyState >= 1), 15000);
    v.onloadeddata = () => { clearTimeout(timer); done(true); };
    v.onloadedmetadata = () => { if (v.readyState < 2) v.play().then(() => v.pause()).catch(() => {}); };
    v.onerror = () => { clearTimeout(timer); done(false); };
  });
  if (!ok || !v.videoWidth) { v.remove(); return null; }
  const seekTo = (t: number) => new Promise<void>(done => {
    if (Math.abs(v.currentTime - t) < 0.004) return done();
    let n = 0;
    const fin = () => { if (++n === 1) { clearTimeout(timer); v.removeEventListener('seeked', onSeek); done(); } };
    const onSeek = () => {
      // Safari can report "seeked" a moment before the new picture is ready to draw.
      if ((v as any).requestVideoFrameCallback) { (v as any).requestVideoFrameCallback(fin); setTimeout(fin, 60); } else fin();
    };
    const timer = setTimeout(fin, 3000);
    v.addEventListener('seeked', onSeek);
    v.currentTime = t;
  });
  await seekTo(from);
  return {
    w: v.videoWidth, h: v.videoHeight, rot: 0,
    frameAt: async (t: number) => {
      await seekTo(Math.min(t, Math.max(0, (v.duration || t) - 0.02)));
      return { el: v, w: v.videoWidth, h: v.videoHeight, rot: 0 };
    },
    close: () => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); },
  };
}

// A clip ready to give frames between `from` and `to` (seconds in the clip).
export async function openClip(uri: string, from: number, to: number): Promise<Clip | null> {
  const d = await openDecoded(uri, from, to).catch(() => null);
  if (d) return d;
  return openSeeked(uri, from).catch(() => null);
}
