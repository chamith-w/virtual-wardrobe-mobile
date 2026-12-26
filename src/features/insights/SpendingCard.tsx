import { useState } from 'react';
import { View } from 'react-native';
import { Bar, CartesianChart } from 'victory-native';

import { AnimatedPressable, Card, Text } from '@/components/ui';
import { formatMoney } from '@/features/items/stats';
import { useTheme } from '@/theme/ThemeProvider';

import { defaultMonth, type Spending } from './compute';

const PLOT_H = 104;
const BAR_W = 24;

const monthShort = (d: Date) => d.toLocaleDateString(undefined, { month: 'short' });
const monthLong = (d: Date) => d.toLocaleDateString(undefined, { month: 'long' });

/** Spending by purchase month: tap a bar to read it. */
export function SpendingCard({ spending, currency }: { spending: Spending; currency: string }) {
  const { colors } = useTheme();
  const { months, total, otherCurrency } = spending;
  const [picked, setPicked] = useState<string | null>(null);
  const at = months.findIndex((m) => m.key === picked);
  const selected = at < 0 ? defaultMonth(spending) : at;
  const focus = months[selected]!;
  const max = Math.max(...months.map((m) => m.total), 1);
  const money = (n: number) => formatMoney(n, currency, { cents: false });

  return (
    <Card radius="lg" padded={false} className="p-[18px]">
      <View className="flex-row items-baseline justify-between gap-3">
        <Text variant="eyebrow" accessibilityRole="header">
          Spending per month
        </Text>
        <Text variant="caption" weight="semibold">
          {money(total)} since {monthLong(months[0]!.month)}
        </Text>
      </View>
      <View className="mt-2.5 flex-row items-baseline gap-2" accessibilityLiveRegion="polite">
        <Text variant="display2">{money(focus.total)}</Text>
        <Text variant="bodySm" tone="muted">
          in {monthLong(focus.month)}
          {focus.pieces > 0 ? ` · ${focus.pieces} ${focus.pieces === 1 ? 'piece' : 'pieces'}` : ''}
        </Text>
      </View>
      <View className="mt-3.5">
        <View
          className="border-b border-line-strong"
          style={{ height: PLOT_H }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
        >
          <CartesianChart
            data={months.map((m, i) => ({ month: i, total: m.total }))}
            xKey="month"
            yKeys={['total']}
            // Half a step of room each side, so the bars sit over their labels.
            domain={{ x: [-0.5, months.length - 0.5], y: [0, max] }}
            // The amount is read out above, so gridlines without values would only add noise.
            xAxis={{ lineWidth: 0 }}
            yAxis={[{ lineWidth: 0 }]}
            frame={{ lineWidth: 0 }}
          >
            {({ points, chartBounds }) =>
              points.total.map((point, i) =>
                months[i] && months[i].total > 0 ? (
                  <Bar
                    key={months[i].key}
                    points={[point]}
                    chartBounds={chartBounds}
                    barWidth={BAR_W}
                    roundedCorners={{ topLeft: 4, topRight: 4 }}
                    color={i === selected ? colors.accent : colors.rail}
                  />
                ) : null,
              )
            }
          </CartesianChart>
        </View>
        <View className="h-8 flex-row" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {months.map((m, i) => (
            <View key={m.key} className="flex-1 items-center justify-center">
              <Text variant="caption" weight="semibold" tone={i === selected ? 'ink' : 'muted'}>
                {monthShort(m.month)}
              </Text>
            </View>
          ))}
        </View>
        {/* Whole columns are tappable, not just the bars. */}
        <View className="absolute inset-0 flex-row">
          {months.map((m, i) => (
            <AnimatedPressable
              key={m.key}
              accessibilityLabel={`${monthLong(m.month)}, ${money(m.total)}`}
              accessibilityState={{ selected: i === selected }}
              hitSlop={0}
              onPress={() => setPicked(m.key)}
              className="flex-1"
            />
          ))}
        </View>
      </View>
      {otherCurrency > 0 ? (
        <Text variant="caption" className="mt-1.5">
          {otherCurrency === 1
            ? '1 piece priced in another currency isn’t counted.'
            : `${otherCurrency} pieces priced in other currencies aren’t counted.`}
        </Text>
      ) : null}
    </Card>
  );
}
