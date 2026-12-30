// ODDO's own sample clips (AI-made for ODDO with Kling, 9:16, 5 s, in app/public/reels/clips/<name>.mp4).
// Each template shows the clips that fit it, in its tile preview and in the editor before people add their own.
export const SAMPLE_CLIPS = ['dawn', 'deadlift', 'squat', 'bench', 'pullup', 'ropes', 'boxing', 'chalk', 'sprint', 'gymwalk', 'trainer', 'class'];

const BY_TEMPLATE: Record<string, string[]> = {
  dayone: ['dawn', 'chalk', 'deadlift', 'bench', 'pullup', 'ropes'],
  workout: ['squat', 'deadlift', 'bench', 'pullup', 'ropes'],
  beast: ['boxing', 'ropes', 'chalk', 'deadlift', 'sprint', 'pullup'],
  pr: ['chalk', 'deadlift', 'bench'],
  pov: ['dawn', 'chalk', 'sprint', 'ropes', 'boxing', 'pullup'],
  glowup: ['squat', 'sprint', 'class'],
  numbers: ['sprint', 'squat', 'bench', 'class'],
  cinema: ['gymwalk', 'dawn', 'chalk', 'sprint'],
  tour: ['gymwalk', 'class', 'dawn', 'squat', 'trainer'],
  newyear: ['class', 'gymwalk', 'trainer', 'dawn', 'squat'],
  tips: ['trainer', 'squat', 'deadlift', 'bench'],
  client: ['squat', 'trainer', 'class'],
};

export const samplesFor = (id: string) => BY_TEMPLATE[id] ?? SAMPLE_CLIPS.slice(0, 5);
