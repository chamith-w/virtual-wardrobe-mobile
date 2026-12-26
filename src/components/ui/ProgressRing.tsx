import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { useMotionReduced } from '@/theme/motion';
import { useTheme } from '@/theme/ThemeProvider';
import { durations, springs } from '@/theme/tokens';

/** A ring that springs round to `share` (0–1), clockwise from the top. Decorative: label what's next to it. */
export function ProgressRing({
  share,
  size,
  thickness,
  children,
}: {
  share: number;
  size: number;
  thickness: number;
  /** Shown in the middle. */
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const reduced = useMotionReduced();
  const end = useSharedValue(reduced ? share : 0);

  useEffect(() => {
    end.set(reduced ? withTiming(share, { duration: durations.reducedFade }) : withSpring(share, springs.gentle));
  }, [end, reduced, share]);

  const inset = thickness / 2;
  const path = Skia.PathBuilder.Make()
    .addArc(Skia.XYWHRect(inset, inset, size - thickness, size - thickness), -90, 359.99)
    .detach();

  return (
    <View
      style={{ width: size, height: size }}
      className="items-center justify-center"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Canvas style={{ position: 'absolute', width: size, height: size }}>
        <Path path={path} style="stroke" strokeWidth={thickness} color={colors.surfaceTinted} />
        {share > 0 ? (
          <Path
            path={path}
            style="stroke"
            strokeWidth={thickness}
            strokeCap="round"
            color={colors.accentSecondary}
            start={0}
            end={end}
          />
        ) : null}
      </Canvas>
      {children}
    </View>
  );
}
