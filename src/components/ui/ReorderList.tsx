import { GripVertical } from 'lucide-react-native';
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptics } from '@/lib/haptics';
import { useMotionReduced } from '@/theme/motion';
import { useTheme } from '@/theme/ThemeProvider';
import { durations, springs } from '@/theme/tokens';

import { AnimatedPressable } from './AnimatedPressable';
import { Text } from './Text';

const ROW_H = 76;

export type ReorderRowData = { id: string; title: string; caption: string; icon: ReactNode };

function Row({
  row,
  index,
  total,
  order,
  activeId,
  hint,
  onCommit,
  onMove,
  onPress,
}: {
  row: ReorderRowData;
  /** Position when first shown; afterwards `order` drives it. */
  index: number;
  total: number;
  order: SharedValue<string[]>;
  activeId: SharedValue<string>;
  hint: string;
  onCommit: (ids: string[]) => void;
  onMove: (id: string, by: number) => void;
  onPress: (id: string) => void;
}) {
  const { colors, isDark } = useTheme();
  const reduced = useMotionReduced();
  const id = row.id;
  const top = useSharedValue(index * ROW_H);
  const startTop = useSharedValue(0);

  // Another row moved past this one: glide to the new slot.
  useAnimatedReaction(
    () => order.get().indexOf(id),
    (at, previous) => {
      if (at === previous || activeId.get() === id || at < 0) return;
      const to = at * ROW_H;
      top.set(reduced ? withTiming(to, { duration: durations.reducedFade }) : withSpring(to, springs.gentle));
    },
  );

  const pan = Gesture.Pan()
    .minDistance(0)
    .onStart(() => {
      activeId.set(id);
      startTop.set(top.get());
      scheduleOnRN(haptics.press);
    })
    .onUpdate((e) => {
      const y = Math.min(Math.max(startTop.get() + e.translationY, 0), (total - 1) * ROW_H);
      top.set(y);
      const list = order.get();
      const from = list.indexOf(id);
      const to = Math.round(y / ROW_H);
      if (to !== from && from >= 0) {
        const next = list.slice();
        next.splice(from, 1);
        next.splice(to, 0, id);
        order.set(next);
        scheduleOnRN(haptics.tap);
      }
    })
    .onFinalize(() => {
      if (activeId.get() !== id) return;
      activeId.set('');
      const to = order.get().indexOf(id) * ROW_H;
      top.set(reduced ? withTiming(to, { duration: durations.reducedFade }) : withSpring(to, springs.bouncy));
      scheduleOnRN(onCommit, order.get());
    });

  const style = useAnimatedStyle(() => {
    const lifted = activeId.get() === id;
    return {
      zIndex: lifted ? 10 : 0,
      shadowOpacity: withTiming(lifted ? (isDark ? 0.5 : 0.18) : 0, { duration: 160 }),
      transform: [{ translateY: top.get() }, { scale: withSpring(lifted && !reduced ? 1.03 : 1, springs.snappy) }],
    };
  });

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: 0,
          right: 0,
          height: ROW_H,
          shadowColor: colors.shadow,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 8 },
        },
        style,
      ]}
    >
      <View className="mb-2 flex-1 flex-row items-center rounded-md border border-line bg-surface pl-3">
        <AnimatedPressable
          accessibilityLabel={`${row.title}, ${row.caption}`}
          accessibilityHint={hint}
          accessibilityActions={[
            { name: 'moveUp', label: 'Move up' },
            { name: 'moveDown', label: 'Move down' },
          ]}
          onAccessibilityAction={(e) => onMove(id, e.nativeEvent.actionName === 'moveUp' ? -1 : 1)}
          onPress={() => onPress(id)}
          scaleTo={0.98}
          className="h-full flex-1 flex-row items-center gap-3.5"
        >
          <View className="h-[46px] w-[46px] items-center justify-center rounded-[16px] bg-surface-tinted">
            {row.icon}
          </View>
          <View className="flex-1 gap-0.5">
            <Text variant="body" weight="semibold" numberOfLines={1}>
              {row.title}
            </Text>
            <Text variant="caption" numberOfLines={1}>
              {row.caption}
            </Text>
          </View>
        </AnimatedPressable>
        <GestureDetector gesture={pan}>
          <View
            className="h-full w-12 items-center justify-center"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <GripVertical size={20} color={colors.faint} strokeWidth={1.9} />
          </View>
        </GestureDetector>
      </View>
    </Animated.View>
  );
}

/**
 * Rows you can drag by their handle, with "Move up" and "Move down" as
 * screen-reader actions. Tapping a row opens it. The list is as tall as its
 * rows: put it in a gesture-handler ScrollView and switch scrolling off while
 * `onDraggingChange` says a row is lifted.
 */
export function ReorderList({
  rows,
  hint,
  onReorder,
  onPress,
  onDraggingChange,
}: {
  rows: readonly ReorderRowData[];
  /** What tapping a row does, for screen readers. */
  hint: string;
  onReorder: (ids: string[]) => void;
  onPress: (id: string) => void;
  onDraggingChange: (dragging: boolean) => void;
}) {
  const ids = rows.map((r) => r.id);
  const key = ids.join('|');
  const order = useSharedValue<string[]>(ids);
  const activeId = useSharedValue('');
  useEffect(() => {
    order.set(key ? key.split('|') : []);
  }, [key, order]);
  useAnimatedReaction(
    () => activeId.get() !== '',
    (now, before) => {
      if (now !== before) scheduleOnRN(onDraggingChange, now);
    },
  );

  const commit = (next: string[]) => {
    if (next.join('|') === key) return;
    onReorder(next);
    haptics.dropSuccess();
  };
  const move = (id: string, by: number) => {
    const from = ids.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= ids.length) return;
    const next = ids.slice();
    next.splice(from, 1);
    next.splice(to, 0, id);
    order.set(next);
    onReorder(next);
    haptics.tap();
  };

  return (
    <View style={{ height: rows.length * ROW_H }}>
      {rows.map((row, i) => (
        <Row
          key={row.id}
          row={row}
          index={i}
          total={rows.length}
          order={order}
          activeId={activeId}
          hint={hint}
          onCommit={commit}
          onMove={move}
          onPress={onPress}
        />
      ))}
    </View>
  );
}
