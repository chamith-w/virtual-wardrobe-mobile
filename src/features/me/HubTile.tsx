import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AnimatedPressable, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export type HubTint = 'secondary' | 'accent' | 'warning' | 'plain';

/** One of the hub's tools (Me.dc.html): icon, name, and what's waiting there. */
export function HubTile({
  title,
  hint,
  icon,
  tint = 'plain',
  onPress,
}: {
  title: string;
  hint: string;
  icon: (color: string) => ReactNode;
  tint?: HubTint;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const [fill, ink] = {
    secondary: [colors.accentSecondarySoft, colors.accentSecondary],
    accent: [colors.accentSoft, colors.accentText],
    warning: [colors.warningSoft, colors.warning],
    plain: [colors.surfaceTinted, colors.ink],
  }[tint] as [string, string];
  return (
    <AnimatedPressable
      accessibilityLabel={`${title}. ${hint}`}
      onPress={onPress}
      scaleTo={0.97}
      hitSlop={0}
      className="min-h-[112px] justify-between gap-3 rounded-[24px] border border-line bg-surface p-3.5"
      style={{ flexBasis: '47%', flexGrow: 1 }}
    >
      <View className="h-10 w-10 items-center justify-center rounded-[14px]" style={{ backgroundColor: fill }}>
        {icon(ink)}
      </View>
      <View>
        <Text variant="title2" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="caption" weight="semibold" numberOfLines={1} className="mt-0.5">
          {hint}
        </Text>
      </View>
    </AnimatedPressable>
  );
}
