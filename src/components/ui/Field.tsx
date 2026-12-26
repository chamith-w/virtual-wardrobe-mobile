import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import type { ReactNode } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { fontFamily } from '@/theme/tokens';

import { Text } from './Text';

export type FieldProps = TextInputProps & {
  label: string;
  error?: string | null;
  /** A control at the end of the input (a currency button). */
  trailing?: ReactNode;
  /** Inside a bottom sheet: the sheet then moves with the keyboard. */
  inSheet?: boolean;
  className?: string;
};

/** A labelled text input on a tinted fill, with an error line under it. */
export function Field({ label, error, trailing, inSheet = false, className, style, ...input }: FieldProps) {
  const { colors } = useTheme();
  const Input = inSheet ? BottomSheetTextInput : TextInput;
  return (
    <View className={['gap-2', className ?? 'flex-1'].join(' ')}>
      <Text variant="eyebrow">{label}</Text>
      <View
        className="flex-row items-center rounded-[14px] bg-surface-tinted"
        style={error ? { borderWidth: 1.5, borderColor: colors.danger } : undefined}
      >
        <Input
          placeholderTextColor={colors.muted}
          selectionColor={colors.accent}
          accessibilityLabel={label}
          maxFontSizeMultiplier={1.5}
          style={[
            {
              flex: 1,
              minHeight: 48,
              paddingHorizontal: 14,
              fontFamily: fontFamily.sansMedium,
              fontSize: 15,
              color: colors.ink,
            },
            style,
          ]}
          {...input}
        />
        {trailing}
      </View>
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
