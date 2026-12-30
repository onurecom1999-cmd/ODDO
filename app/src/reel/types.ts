// A reel as the renderer sees it: where each cut comes from, which text shows when, the music and the end card.
// Plain data, so it can cross into the phone's web view as JSON.
export type ReelMedia = { uri: string; kind: 'video' | 'image'; seconds?: number };
export type TextStyle = 'hook' | 'big' | 'counter' | 'tag' | 'cta';
// Times in seconds of the finished reel. Words between *stars* are drawn in ODDO green.
export type ReelText = { text: string; style: TextStyle; from: number; to: number };
// Movement inside one shot. 'pulse' and 'shake' hit on every beat of the music.
export type Fx = 'zoomin' | 'zoomout' | 'punch' | 'pulse' | 'shake' | 'none';
// How a shot comes in (the cut before it).
export type Trans = 'cut' | 'flash' | 'zoom' | 'whip' | 'spin' | 'glitch' | 'slide' | 'fade' | 'shake' | 'blur';
export type Look = 'punchy' | 'bw' | 'warm' | 'cold' | 'clean';
// speed: 0.5 = slow motion, 1 = normal, 1.5 = faster. start is in the clip's own seconds.
export type ReelSeg = { media: number; start: number; dur: number; fx: Fx; trans: Trans; speed?: number; bw?: boolean };
export type ReelEnd = { title: string; sub: string; code?: string; foot: string };
// Music: the file and where in it the reel starts. beats are the reel's own beat times (for pulse/shake).
export type ReelAudio = { url: string; aac?: string; start: number; volume?: number };
export type ReelSpec = {
  w: number; h: number; fps: number; segs: ReelSeg[]; texts: ReelText[]; end?: ReelEnd; mark: boolean;
  look?: Look; beats?: number[]; audio?: ReelAudio; bitrate?: number;
  // Ultimate: the person's own logo in the corner instead of the ODDO mark (shown even when mark is false).
  logo?: string;
};
export type ReelResult = { uri: string; mime: string; ext: 'mp4' | 'webm'; blob?: Blob };

// What ODDO learned about one clip: how much moves, how bright and how sharp it is, over time.
export type ClipSample = { t: number; motion: number; light: number; sharp: number };
export type ClipInfo = { seconds: number; video: boolean; samples: ClipSample[]; thumb?: string; thumbs?: string[] };
