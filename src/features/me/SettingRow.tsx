import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AnimatedPressable, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

function Labels({ label, hint }: { label: string; hint?: string }) {
  return (
    <View className="min-w-0 flex-1 gap-0.5">
      <Text variant="body" weight="medium">
        {label}
      </Text>
      {hint ? (
        <Text variant="caption" numberOfLines={2}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const ROW = 'min-h-[60px] flex-row items-center justify-between gap-4 border-b border-line py-2.5';

/** A setting with its control at the end (a toggle, a segmented choice). */
export function SettingRow({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View className={ROW}>
      <Labels label={label} hint={hint} />
      {children}
    </View>
  );
}

/** A setting that opens something. */
export function SettingLink({
  label,
  hint,
  value,
  icon: Icon = ChevronRight,
  onPress,
}: {
  label: string;
  hint?: string;
  /** The current choice, shown before the icon. */
  value?: string;
  icon?: LucideIcon;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <AnimatedPressable
      accessibilityLabel={[label, value, hint].filter(Boolean).join('. ')}
      onPress={onPress}
      scaleTo={0.985}
      hitSlop={0}
      className={ROW}
    >
      <Labels label={label} hint={hint} />
      <View className="flex-row items-center gap-1.5">
        {value ? (
          <Text variant="bodySm" tone="muted">
            {value}
          </Text>
        ) : null}
        <Icon size={18} color={colors.muted} strokeWidth={1.9} />
      </View>
    </AnimatedPressable>
  );
}
