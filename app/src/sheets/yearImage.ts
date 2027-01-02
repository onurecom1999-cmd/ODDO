// The phone apps capture YearStory (Year.tsx); only web draws the story on a canvas.
export type YearText = { kicker: string; title: string; rows: [string, string][]; end: string; url: string };
export async function yearImage(_s: YearText): Promise<Blob | null> { return null; }
