// A reel as the renderer sees it: where each cut comes from, which text shows when, and the end card.
// Plain data, so it can cross into the phone's web view as JSON.
export type ReelMedia = { uri: string; kind: 'video' | 'image'; seconds?: number };
export type TextStyle = 'hook' | 'big' | 'counter' | 'tag' | 'cta';
// Times in seconds of the finished reel. Words between *stars* are drawn in ODDO green.
export type ReelText = { text: string; style: TextStyle; from: number; to: number };
export type Fx = 'zoomin' | 'zoomout' | 'punch' | 'none';
export type ReelSeg = { media: number; start: number; dur: number; fx: Fx; flash?: boolean };
export type ReelEnd = { title: string; sub: string; code?: string; foot: string };
export type ReelSpec = { w: number; h: number; fps: number; segs: ReelSeg[]; texts: ReelText[]; end?: ReelEnd; mark: boolean };
export type ReelResult = { uri: string; mime: string; ext: 'mp4' | 'webm'; blob?: Blob };
