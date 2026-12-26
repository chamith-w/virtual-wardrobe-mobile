import { useEffect } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Cutout, Text } from '@/components/ui';
import { itemEyebrow } from '@/features/items/describe';
import { formatCostPerWear } from '@/features/items/stats';
import { formatShortDay } from '@/lib/dates';
import { useMotionReduced } from '@/theme/motion';
import { useTheme } from '@/theme/ThemeProvider';
import { durations, springs } from '@/theme/tokens';

import type { DeckPiece } from './decisions';
import { idleDays, SWIPE_X, SWIPE_Y, swipeDecision, type Decision } from './queue';

/** Where a decided card flies to. */
function exitFor(decision: Decision, width: number, height: number) {
  'worklet';
  if (decision === 'keep') return { x: width * 1.4, y: 40 };
  if (decision === 'donate') return { x: -width * 1.4, y: 40 };
  return { x: 0, y: decision === 'sell' ? -height * 1.1 : height * 1.1 };
}

function Stamp({
  label,
  color,
  tilt,
  place,
  strength,
}: {
  label: string;
  color: string;
  tilt: number;
  place: 'left' | 'right' | 'bottom' | 'top';
  strength: () => number;
}) {
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, strength())) }));
  const at = {
    left: { left: 20, top: 24 },
    right: { right: 20, top: 24 },
    bottom: { left: 0, right: 0, bottom: 20 },
    top: { left: 0, right: 0, top: 24 },
  }[place];
  return (
    <Animated.View
      style={[{ position: 'absolute', alignItems: 'center' }, at, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View
        className="rounded-sm bg-surface px-3 py-1"
        style={{ borderWidth: 3, borderColor: color, transform: [{ rotate: `${tilt}deg` }] }}
      >
        <Text variant="title1" weight="bold" style={{ color, letterSpacing: 1.5 }} maxFontSizeMultiplier={1.1}>
          {label}
        </Text>
      </View>
    </Animated.View>
  );
}

/** "Last worn 3 Jun · 124 days ago", or since when it's been waiting. */
function wornLine(piece: DeckPiece, now: Date): { lead: string; ago: string } {
  const days = `${idleDays(piece, now)} days`;
  return piece.lastWornAt
    ? { lead: `Last worn ${formatShortDay(piece.lastWornAt)}`, ago: `${days} ago` }
    : { lead: 'Never worn', ago: `in your closet for ${days}` };
}

/**
 * One card of the deck. `depth` is its place: 0 on top, 1 and 2 peeking out
 * behind, -1 just decided (it flies off, and flies back in on undo).
 */
export function DeckCard({
  piece,
  depth,
  decision,
  width,
  height,
  now,
  lift,
  onDecide,
}: {
  piece: DeckPiece;
  depth: number;
  /** How it was decided, when it has been. */
  decision: Decision | null;
  width: number;
  height: number;
  now: Date;
  /** 0–1: how far the top card has been pulled, which brings the ones behind forward. */
  lift: SharedValue<number>;
  onDecide: (id: string, decision: Decision) => void;
}) {
  const { colors, isDark } = useTheme();
  const reduced = useMotionReduced();
  const screen = useWindowDimensions();
  const gone = depth < 0;
  const start = gone && decision && !reduced ? exitFor(decision, screen.width, screen.height) : { x: 0, y: 0 };
  const x = useSharedValue(start.x);
  const y = useSharedValue(start.y);
  const place = useSharedValue(Math.max(0, depth));
  const shown = useSharedValue(gone ? 0 : 1);
  /** Set by a swipe that has already sent the card on its way. */
  const flying = useSharedValue(false);
  const { width: sw, height: sh } = screen;

  useEffect(() => {
    const settle = (to: number) =>
      reduced ? withTiming(to, { duration: durations.reducedFade }) : withSpring(to, springs.gentle);
    if (gone && decision) {
      if (!flying.get() && !reduced) {
        const exit = exitFor(decision, sw, sh);
        x.set(withSpring(exit.x, springs.gentle));
        y.set(withSpring(exit.y, springs.gentle));
      }
      shown.set(withTiming(0, { duration: reduced ? durations.reducedFade : 380 }));
      return;
    }
    flying.set(false);
    x.set(settle(0));
    y.set(settle(0));
    place.set(settle(depth));
    shown.set(withTiming(1, { duration: durations.reducedFade }));
  }, [decision, depth, flying, gone, place, reduced, sh, shown, sw, x, y]);

  const id = piece.id;
  const pan = Gesture.Pan()
    .enabled(depth === 0)
    .minDistance(6)
    .onUpdate((e) => {
      x.set(e.translationX);
      y.set(e.translationY);
      lift.set(Math.min(1, Math.hypot(e.translationX, e.translationY) / 200));
    })
    .onEnd((e) => {
      const made = swipeDecision(e.translationX, e.translationY, e.velocityX, e.velocityY);
      if (!made) return;
      flying.set(true);
      if (!reduced) {
        const exit = exitFor(made, sw, sh);
        x.set(withSpring(exit.x, { ...springs.gentle, velocity: e.velocityX }));
        y.set(withSpring(exit.y, { ...springs.gentle, velocity: e.velocityY }));
      }
      scheduleOnRN(onDecide, id, made);
    })
    .onFinalize(() => {
      if (flying.get()) return;
      x.set(reduced ? withTiming(0, { duration: durations.reducedFade }) : withSpring(0, springs.bouncy));
      y.set(reduced ? withTiming(0, { duration: durations.reducedFade }) : withSpring(0, springs.bouncy));
      lift.set(withSpring(0, springs.gentle));
    });

  const style = useAnimatedStyle(() => {
    const back = Math.max(0, place.get() - lift.get() * 0.9 * Math.min(1, place.get()));
    return {
      opacity: shown.get(),
      transform: [
        { translateX: x.get() },
        { translateY: y.get() + back * 16 },
        { rotate: reduced ? '0deg' : `${Math.max(-24, Math.min(24, x.get() / 14))}deg` },
        { scale: 1 - back * 0.05 },
      ],
    };
  });

  // Only the direction that would win shows its stamp.
  const sideways = () => {
    'worklet';
    return Math.abs(x.get()) >= Math.abs(y.get());
  };
  const worn = wornLine(piece, now);
  const perWear = piece.price ? `${formatCostPerWear(piece.price, piece.wearCount, piece.currency)} per wear` : null;
  const art = Math.round(height * 0.47);

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        pointerEvents={depth === 0 ? 'auto' : 'none'}
        accessible={depth === 0}
        accessibilityElementsHidden={depth !== 0}
        importantForAccessibility={depth === 0 ? 'yes' : 'no-hide-descendants'}
        accessibilityLabel={`${piece.name}. ${worn.lead}, ${worn.ago}. Worn ${piece.wearCount} times`}
        accessibilityActions={[
          { name: 'keep', label: 'Keep' },
          { name: 'donate', label: 'Donate' },
          { name: 'sell', label: 'Sell' },
          { name: 'later', label: 'Decide later' },
        ]}
        onAccessibilityAction={(e) => onDecide(id, e.nativeEvent.actionName as Decision)}
        style={[
          {
            position: 'absolute',
            width,
            height,
            zIndex: 10 - depth,
            borderRadius: 30,
            backgroundColor: colors.surface,
            shadowColor: colors.shadow,
            shadowOpacity: isDark ? 0.4 : 0.16,
            shadowRadius: 22,
            shadowOffset: { width: 0, height: 12 },
            elevation: 6,
          },
          style,
        ]}
      >
        <View className="flex-1 overflow-hidden rounded-[30px] border border-line">
          <View className="flex-1 items-center justify-center bg-surface-tinted">
            <Cutout uri={piece.cutoutUri ?? piece.thumbUri} width={art * 0.84} height={art} shadow="lifted" />
            <Stamp
              label="KEEP"
              color={colors.success}
              tilt={-12}
              place="left"
              strength={() => {
                'worklet';
                return sideways() ? x.get() / SWIPE_X : 0;
              }}
            />
            <Stamp
              label="DONATE"
              color={colors.accentText}
              tilt={12}
              place="right"
              strength={() => {
                'worklet';
                return sideways() ? -x.get() / SWIPE_X : 0;
              }}
            />
            <Stamp
              label="SELL"
              color={colors.warning}
              tilt={0}
              place="bottom"
              strength={() => {
                'worklet';
                return sideways() ? 0 : -y.get() / SWIPE_Y;
              }}
            />
            <Stamp
              label="LATER"
              color={colors.muted}
              tilt={0}
              place="top"
              strength={() => {
                'worklet';
                return sideways() ? 0 : y.get() / SWIPE_Y;
              }}
            />
          </View>
          <View className="px-5 pb-5 pt-4">
            <Text variant="eyebrow" numberOfLines={1}>
              {itemEyebrow(piece)}
            </Text>
            <Text variant="display3" className="mt-1.5" numberOfLines={2}>
              {piece.name}
            </Text>
            <Text variant="bodySm" weight="semibold" className="mt-2">
              {worn.lead}
              <Text variant="bodySm" tone="muted">
                {' '}
                · {worn.ago}
              </Text>
            </Text>
            <Text variant="bodySm" tone="muted" className="mt-0.5">
              {[`Worn ${piece.wearCount}×`, perWear].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}
