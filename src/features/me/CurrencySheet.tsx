import { Check } from 'lucide-react-native';
import type { RefObject } from 'react';
import { View } from 'react-native';

import { AnimatedPressable, Sheet, Text, type SheetRef } from '@/components/ui';
import { CURRENCIES } from '@/features/items/details/options';
import { usePreferences } from '@/store/preferences';
import { useTheme } from '@/theme/ThemeProvider';

const CURRENCY_NAME: Record<(typeof CURRENCIES)[number], string> = {
  USD: 'US dollar',
  EUR: 'Euro',
  GBP: 'British pound',
  AUD: 'Australian dollar',
  CAD: 'Canadian dollar',
  JPY: 'Japanese yen',
  INR: 'Indian rupee',
  LKR: 'Sri Lankan rupee',
};

/** "$", "€", "Rs"… as this phone writes it. */
export function currencySymbol(currency: string): string {
  try {
    const parts = new Intl.NumberFormat(undefined, { style: 'currency', currency }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
}

/** Me → Settings → Currency: what new prices start in and what Insights adds up. */
export function CurrencySheet({ ref }: { ref: RefObject<SheetRef | null> }) {
  const { colors } = useTheme();
  const currency = usePreferences((s) => s.currency);
  const setCurrency = usePreferences((s) => s.setCurrency);
  return (
    <Sheet ref={ref} eyebrow="Settings" title="Currency" snapPoints={['78%']} scrollable>
      <Text variant="bodySm" tone="muted">
        For new prices and for Insights. Pieces you’ve already priced keep their own currency; nothing is converted.
      </Text>
      <View className="mt-3">
        {CURRENCIES.map((c) => {
          const on = c === currency;
          return (
            <AnimatedPressable
              key={c}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={CURRENCY_NAME[c]}
              onPress={() => {
                setCurrency(c);
                ref.current?.dismiss();
              }}
              scaleTo={0.98}
              className="min-h-[56px] flex-row items-center gap-3.5 border-b border-line py-1.5"
            >
              <View className="h-9 min-w-[44px] items-center justify-center rounded-pill bg-surface-tinted px-2.5">
                <Text variant="bodySm" weight="semibold">
                  {currencySymbol(c)}
                </Text>
              </View>
              <Text variant="body" weight="medium" className="flex-1">
                {CURRENCY_NAME[c]}
              </Text>
              <Text variant="caption">{c}</Text>
              {on ? <Check size={18} color={colors.accentSecondary} strokeWidth={2.4} /> : null}
            </AnimatedPressable>
          );
        })}
      </View>
    </Sheet>
  );
}
