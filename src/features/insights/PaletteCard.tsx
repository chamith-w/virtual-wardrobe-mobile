import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Pie, PolarChart } from 'victory-native';

import { AnimatedPressable, Card, Text } from '@/components/ui';
import { haptics } from '@/lib/haptics';
import { useMotionReduced } from '@/theme/motion';
import { useTheme } from '@/theme/ThemeProvider';
import { durations, springs } from '@/theme/tokens';

import { paletteSentence, paletteShares, rotationFor, segmentAt, shortestTurn, type PaletteShare } from './compute';
import type { InsightPiece } from './useInsights';

const RING = 150;
const THICKNESS = 22;
const HOLE = RING - THICKNESS * 2;
const GAP = 2;

const countLabel = (n: number) => `${n} ${n === 1 ? 'piece' : 'pieces'}`;

function Ring({
  shares,
  selected,
  onSelect,
  hexOf,
}: {
  shares: PaletteShare[];
  selected: number;
  onSelect: (index: number) => void;
  hexOf: (share: PaletteShare) => string;
}) {
  const { colors } = useTheme();
  const reduced = useMotionReduced();
  const target = rotationFor(shares, selected);
  const turn = useSharedValue(target);

  // The chosen segment comes round to twelve o'clock, the short way.
  useEffect(() => {
    const to = shortestTurn(turn.get(), target);
    turn.set(reduced ? withTiming(to, { duration: durations.reducedFade }) : withSpring(to, springs.gentle));
  }, [reduced, target, turn]);

  const tap = Gesture.Tap()
    .runOnJS(true)
    .onEnd((e) => {
      const at = segmentAt(
        e.x - RING / 2,
        e.y - RING / 2,
        shares,
        // A little forgiving on both edges of a 22pt band.
        { inner: HOLE / 2 - 10, outer: RING / 2 + 10 },
        turn.get(),
      );
      if (at === null || at === selected) return;
      haptics.tap();
      onSelect(at);
    });

  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  const focus = shares[selected];
  if (!focus) return null;

  return (
    <GestureDetector gesture={tap}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Colour ring: ${shares.map((s) => `${s.name}, ${countLabel(s.count)}`).join('; ')}`}
        style={{ width: RING, height: RING }}
      >
        <Animated.View style={[{ width: RING, height: RING }, style]}>
          <PolarChart
            data={shares.map((s) => ({ label: s.name, value: s.count, color: hexOf(s) }))}
            labelKey="label"
            valueKey="value"
            colorKey="color"
          >
            <Pie.Chart innerRadius={HOLE / 2} startAngle={-90} size={RING}>
              {() => (
                <>
                  <Pie.Slice />
                  {shares.length > 1 ? (
                    <Pie.SliceAngularInset
                      angularInset={{ angularStrokeWidth: GAP, angularStrokeColor: colors.surface }}
                    />
                  ) : null}
                </>
              )}
            </Pie.Chart>
          </PolarChart>
          {/* Hairlines so whites and creams read against the card. */}
          <View
            className="absolute inset-0 border border-line-strong"
            style={{ borderRadius: RING / 2 }}
            pointerEvents="none"
          />
          <View
            className="absolute border border-line-strong"
            style={{ inset: THICKNESS - 1, borderRadius: HOLE / 2 + 1 }}
            pointerEvents="none"
          />
        </Animated.View>
        <View className="absolute inset-0 items-center justify-center" pointerEvents="none">
          <Text variant="display3" style={{ fontSize: 28, lineHeight: 32 }}>
            {focus.count}
          </Text>
          <Text variant="caption" weight="semibold" numberOfLines={1} style={{ maxWidth: HOLE - 18 }}>
            {focus.name}
          </Text>
        </View>
        {/* Points at the segment the middle is describing. */}
        <View
          className="absolute bg-ink"
          style={{ width: 3, height: 7, borderRadius: 2, left: RING / 2 - 1.5, top: THICKNESS + 3 }}
          pointerEvents="none"
        />
      </View>
    </GestureDetector>
  );
}

/** Colour shares of the closet: tap a segment or its row to bring it to the top. */
export function PaletteCard({ items }: { items: readonly InsightPiece[] }) {
  const { colors } = useTheme();
  const shares = paletteShares(items);
  const [picked, setPicked] = useState<string | null>(null);
  const at = shares.findIndex((s) => s.name === picked);
  const selected = at < 0 ? 0 : at;
  const hexOf = (s: PaletteShare) => s.hex ?? colors.rail;
  const sentence = paletteSentence(items);
  if (shares.length === 0) return null;

  return (
    <Card radius="lg" padded={false} className="p-[18px]">
      <Text variant="eyebrow" accessibilityRole="header">
        Your palette
      </Text>
      <View className="mt-3.5 flex-row items-center gap-5">
        <Ring shares={shares} selected={selected} hexOf={hexOf} onSelect={(i) => setPicked(shares[i]!.name)} />
        <Text variant="display3" className="flex-1" style={{ fontSize: 19, lineHeight: 25, letterSpacing: -0.3 }}>
          {sentence}
        </Text>
      </View>
      <View className="mt-3 flex-row flex-wrap">
        {shares.map((s, i) => {
          const on = i === selected;
          return (
            <AnimatedPressable
              key={s.name}
              accessibilityLabel={`${s.name}, ${countLabel(s.count)}, ${Math.round(s.share * 100)}%`}
              accessibilityState={{ selected: on }}
              hitSlop={0}
              onPress={() => setPicked(s.name)}
              className={[
                'h-11 w-1/2 flex-row items-center gap-2.5 rounded-sm px-2.5',
                on ? 'bg-surface-tinted' : '',
              ].join(' ')}
            >
              <View
                className="h-3.5 w-3.5 rounded-pill border border-line-strong"
                style={{ backgroundColor: hexOf(s) }}
              />
              <Text variant="bodySm" weight={on ? 'semibold' : 'medium'} numberOfLines={1} className="flex-1">
                {s.name}
                {s.folded > 0 ? <Text variant="caption"> {s.folded} colours</Text> : null}
              </Text>
              <Text variant="bodySm" tone="muted" weight="semibold">
                {s.count}
              </Text>
            </AnimatedPressable>
          );
        })}
      </View>
    </Card>
  );
}
