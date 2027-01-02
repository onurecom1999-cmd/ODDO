import type { RunShareData, RunStyle } from './runShareData';

// The phone apps take a snapshot of the preview instead (see RunShare).
export async function runImage(_d: RunShareData, _style: RunStyle): Promise<Blob | null> { return null; }
