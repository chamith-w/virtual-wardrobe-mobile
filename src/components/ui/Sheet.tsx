import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
  useBottomSheetSpringConfigs,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import type { ReactNode, Ref } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMotionReduced } from '@/theme/motion';
import { useTheme } from '@/theme/ThemeProvider';
import { layout, radii } from '@/theme/tokens';

import { Text } from './Text';

export type SheetRef = BottomSheetModal;

export type SheetProps = {
  ref?: Ref<BottomSheetModal>;
  title?: string;
  eyebrow?: string;
  children: ReactNode;
  /** Omit for content-sized sheets (the default). */
  snapPoints?: (string | number)[];
  /** Scrolls its content; without `snapPoints` it fits what's inside, up to most of the screen. */
  scrollable?: boolean;
  onDismiss?: () => void;
  /**
   * Opening this sheet while another is open: 'switch' (default) tucks the
   * other away until this one closes; 'push' stacks this one on top.
   */
  stackBehavior?: 'push' | 'switch' | 'replace';
  /** While something is running that mustn't be walked away from: no swipe or tap outside closes it. */
  locked?: boolean;
};

/** How much of the screen a scrolling, content-sized sheet can take. */
const MAX_FIT = 0.82;

function Backdrop(props: BottomSheetBackdropProps) {
  return (
    <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={0.42} pressBehavior="close" />
  );
}

function LockedBackdrop(props: BottomSheetBackdropProps) {
  return (
    <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={0.42} pressBehavior="none" />
  );
}

/**
 * Themed bottom sheet. Open with `ref.current?.present()`, close with
 * `ref.current?.dismiss()`. Requires <BottomSheetModalProvider> (root layout).
 */
export function Sheet({
  ref,
  title,
  eyebrow,
  children,
  snapPoints,
  scrollable = false,
  onDismiss,
  stackBehavior,
  locked = false,
}: SheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reduced = useMotionReduced();
  const animationConfigs = useBottomSheetSpringConfigs({
    damping: 22,
    stiffness: 220,
    mass: 0.9,
    overshootClamping: false,
    reduceMotion: reduced ? ReduceMotion.Always : ReduceMotion.System,
  });

  const padding = { paddingHorizontal: layout.screenGutter, paddingTop: 4, paddingBottom: insets.bottom + 24 };
  const header =
    title || eyebrow ? (
      <View className="mb-4 gap-1.5">
        {eyebrow ? <Text variant="eyebrow">{eyebrow}</Text> : null}
        {title ? <Text variant="display3">{title}</Text> : null}
      </View>
    ) : null;

  return (
    <BottomSheetModal
      ref={ref}
      snapPoints={snapPoints}
      enableDynamicSizing={!snapPoints}
      maxDynamicContentSize={scrollable ? windowHeight * MAX_FIT : undefined}
      animationConfigs={animationConfigs}
      backdropComponent={locked ? LockedBackdrop : Backdrop}
      enablePanDownToClose={!locked}
      onDismiss={onDismiss}
      stackBehavior={stackBehavior}
      backgroundStyle={{ backgroundColor: colors.surface, borderRadius: radii.lg }}
      handleIndicatorStyle={{ backgroundColor: colors.faint, width: 40, height: 5 }}
      accessible={false}
    >
      {scrollable ? (
        // On the content, not the frame, so a content-sized sheet counts it.
        <BottomSheetScrollView contentContainerStyle={padding}>
          {header}
          {children}
        </BottomSheetScrollView>
      ) : (
        <BottomSheetView style={padding}>
          {header}
          {children}
        </BottomSheetView>
      )}
    </BottomSheetModal>
  );
}
