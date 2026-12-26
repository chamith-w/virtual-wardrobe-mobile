import { View } from 'react-native';

import { GrowBar, Text } from '@/components/ui';

/** A labelled progress bar for work that takes a few seconds. */
export function ProgressLine({ label, share }: { label: string; share: number }) {
  const percent = Math.round(share * 100);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
    >
      <View className="flex-row items-baseline justify-between">
        <Text variant="bodySm" weight="semibold">
          {label}
        </Text>
        <Text variant="caption">{percent}%</Text>
      </View>
      <View className="mt-2 overflow-hidden rounded-[4px] bg-surface-tinted">
        <GrowBar share={share} height={8} />
      </View>
    </View>
  );
}
