import { useEffect } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { useMotionReduced } from '@/theme/motion';
import { useTheme } from '@/theme/ThemeProvider';
import { durations, springs } from '@/theme/tokens';

/** A horizontal bar that springs to its length: square at the baseline, rounded at the data end. */
export function GrowBar({ share, height }: { share: number; height: number }) {
  const { colors } = useTheme();
  const reduced = useMotionReduced();
  const length = useSharedValue(reduced ? share : 0);

  useEffect(() => {
    length.set(reduced ? withTiming(share, { duration: durations.reducedFade }) : withSpring(share, springs.gentle));
  }, [length, reduced, share]);

  const style = useAnimatedStyle(() => ({
    width: `${Math.min(1, Math.max(0, length.get())) * 100}%`,
  }));

  return (
    <Animated.View
      style={[
        {
          height,
          backgroundColor: colors.accentSecondary,
          borderTopRightRadius: 4,
          borderBottomRightRadius: 4,
        },
        style,
      ]}
    />
  );
}
