import Svg, { Path, Rect } from 'react-native-svg';
import { colors } from '../theme';
import { WORD_VB, WORD_OD, WORD_DO, WORD_BAR, MARK_LEFT, MARK_RIGHT, BRAND_GREY, BRAND_GREY_WORD } from './brandPaths';

// ODDO logo "Zwei Hälften": OD (One Day, grey) | DO (Day One). tone 'ink' is for lime backgrounds.
export function Wordmark({ height = 24, tone = 'light' }: { height?: number; tone?: 'light' | 'ink' }) {
  const [x, y, w, h] = WORD_VB;
  const od = tone === 'ink' ? 'rgba(11,11,10,0.45)' : BRAND_GREY_WORD;
  const fg = tone === 'ink' ? colors.ink : colors.text;
  const bar = tone === 'ink' ? colors.ink : colors.accent;
  return (
    <Svg width={(height * w) / h} height={height} viewBox={`${x} ${y} ${w} ${h}`} accessibilityLabel="ODDO">
      <Path d={WORD_OD} fill={od} />
      <Rect x={WORD_BAR[0]} y={WORD_BAR[1]} width={WORD_BAR[2]} height={WORD_BAR[3]} fill={bar} />
      <Path d={WORD_DO} fill={fg} />
    </Svg>
  );
}

// The round mark alone (two D halves back to back).
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="40 40 320 320">
      <Path d={MARK_LEFT} fill={BRAND_GREY} />
      <Path d={MARK_RIGHT} fill={colors.accent} />
    </Svg>
  );
}
