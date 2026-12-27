import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';

import { AnimatedPressable, Card, Cutout, EmptyState, GrowBar, Segmented, Skeleton, Text } from '@/components/ui';
import { openItem } from '@/features/items/openItem';
import { formatCostPerWear, formatMoney } from '@/features/items/stats';
import { formatRelativeDay } from '@/lib/dates';
import { usePreferences } from '@/store/preferences';
import { useTheme, withAlpha } from '@/theme/ThemeProvider';

import {
  bestCostPerWear,
  categoryBreakdown,
  leastWorn,
  mainCurrency,
  mostWorn,
  spendingByMonth,
  wornShare,
  wornTrend,
  type ValuePick,
} from './compute';
import { PaletteCard } from './PaletteCard';
import { SpendingCard } from './SpendingCard';
import { useInsights, type InsightPiece } from './useInsights';

const wears = (n: number) => `${n} ${n === 1 ? 'wear' : 'wears'}`;

function WornLatelyCard({ data, now }: { data: Pick<ReturnType<typeof useInsights>, 'items' | 'wear'>; now: Date }) {
  const [period, setPeriod] = useState<'30' | '90'>('30');
  const days = Number(period);
  const share = wornShare(data.items, data.wear, now, days);
  const trend = wornTrend(share, days);
  return (
    <Card radius="lg" padded={false} className="p-[18px]">
      <View className="flex-row items-center justify-between gap-3">
        <Text variant="eyebrow" accessibilityRole="header">
          Worn lately
        </Text>
        <View className="w-[152px]">
          <Segmented
            size="sm"
            accessibilityLabel="Period"
            value={period}
            onChange={setPeriod}
            options={[
              { value: '30', label: '30 days' },
              { value: '90', label: '90 days' },
            ]}
          />
        </View>
      </View>
      <View className="mt-3 flex-row items-end gap-3" accessible>
        <Text variant="display1" style={{ fontSize: 64, lineHeight: 66, letterSpacing: -2.6 }}>
          {share.percent}%
        </Text>
        <Text variant="bodySm" tone="muted" className="flex-1 pb-2">
          of your wardrobe{'\n'}worn in the last {days} days
        </Text>
      </View>
      <View
        className="mt-2.5 overflow-hidden rounded-[4px] bg-surface-tinted"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <GrowBar share={share.percent / 100} height={12} />
      </View>
      <Text variant="caption" className="mt-2">
        {share.worn} of {share.total} pieces
        {trend ? ` · ${trend}` : share.worn === 0 ? ' · log what you wear on Today to fill this in' : ''}
      </Text>
    </Card>
  );
}

function CategoryCard({ items }: { items: readonly InsightPiece[] }) {
  const rows = categoryBreakdown(items);
  const max = rows[0]?.count ?? 1;
  return (
    <Card radius="lg" padded={false} className="p-[18px]">
      <Text variant="eyebrow" accessibilityRole="header">
        By category
      </Text>
      <View className="mt-3.5 gap-3">
        {rows.map((r) => (
          <View
            key={r.group}
            className="flex-row items-center gap-2.5"
            accessible
            accessibilityLabel={`${r.label}, ${r.count}, ${Math.round(r.share * 100)}% of your closet`}
          >
            <Text variant="bodySm" weight="semibold" numberOfLines={1} style={{ width: 96 }}>
              {r.label}
            </Text>
            <View className="flex-1">
              <GrowBar share={r.count / max} height={10} />
            </View>
            <Text variant="bodySm" tone="muted" weight="semibold" className="text-right" style={{ minWidth: 22 }}>
              {r.count}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

function RankRow({ rank, item, browseIds, now }: { rank: number; item: InsightPiece; browseIds: string[]; now: Date }) {
  const thumb = useRef<ViewInstance>(null);
  const worn = item.lastWornAt ? `Last worn ${formatRelativeDay(item.lastWornAt, now).toLowerCase()}` : 'Not worn yet';
  const sub =
    item.price !== null && item.wearCount > 0
      ? `${worn} · ${formatCostPerWear(item.price, item.wearCount, item.currency)} a wear`
      : worn;
  return (
    <AnimatedPressable
      accessibilityLabel={`${rank}. ${item.name}, ${wears(item.wearCount)}. ${sub}`}
      accessibilityHint="Opens the piece"
      onPress={() => void openItem(item, { from: thumb.current, browseIds })}
      scaleTo={0.98}
      className="flex-row items-center gap-3"
    >
      <Text variant="display3" tone="muted" style={{ width: 16, fontSize: 18, lineHeight: 24 }}>
        {rank}
      </Text>
      <View
        ref={thumb}
        collapsable={false}
        className="items-center justify-center rounded-[14px] bg-surface-tinted"
        style={{ width: 52, height: 56 }}
      >
        <Cutout uri={item.thumbUri} width={38} height={42} />
      </View>
      <View className="min-w-0 flex-1">
        <Text variant="bodySm" weight="semibold" numberOfLines={1}>
          {item.name}
        </Text>
        <Text variant="caption" numberOfLines={1} className="mt-0.5">
          {sub}
        </Text>
      </View>
      <Text variant="display3" style={{ fontSize: 22, lineHeight: 28 }}>
        {item.wearCount}×
      </Text>
    </AnimatedPressable>
  );
}

function WornRankCard({ items, now }: { items: readonly InsightPiece[]; now: Date }) {
  const [order, setOrder] = useState<'most' | 'least'>('most');
  const ranked = order === 'most' ? mostWorn(items) : leastWorn(items, now);
  const ids = ranked.map((i) => i.id);
  return (
    <Card radius="lg" padded={false} className="p-[18px]">
      <View className="flex-row items-center justify-between gap-3">
        <Text variant="eyebrow" accessibilityRole="header">
          {order === 'most' ? 'Most worn' : 'Least worn'}
        </Text>
        <View className="w-[132px]">
          <Segmented
            size="sm"
            accessibilityLabel="Order"
            value={order}
            onChange={setOrder}
            options={[
              { value: 'most', label: 'Most' },
              { value: 'least', label: 'Least' },
            ]}
          />
        </View>
      </View>
      <View className="mt-3.5 gap-2.5">
        {ranked.length === 0 ? (
          <Text variant="bodySm" tone="muted">
            Nothing worn yet. Log an outfit on Today and your favourites show up here.
          </Text>
        ) : (
          ranked.map((item, i) => <RankRow key={item.id} rank={i + 1} item={item} browseIds={ids} now={now} />)
        )}
      </View>
    </Card>
  );
}

function CostPerWearCard({ picks, currency }: { picks: ValuePick<InsightPiece>[]; currency: string }) {
  const { colors } = useTheme();
  const thumb = useRef<ViewInstance>(null);
  const [best, ...rest] = picks;
  if (!best) return null;
  const money = (n: number) => formatMoney(n, currency);
  const then = rest.map((r) => `${r.item.name} ${money(r.perWear)}`).join(' and ');
  return (
    <Card
      tone="secondary"
      radius="lg"
      padded={false}
      className="p-[18px]"
      accessibilityLabel={`Best cost per wear: ${best.item.name}, ${money(best.perWear)} over ${wears(best.item.wearCount)}${then ? `. Then ${then}` : ''}`}
      accessibilityHint="Opens the piece"
      onPress={() => void openItem(best.item, { from: thumb.current, browseIds: picks.map((p) => p.item.id) })}
    >
      <Text variant="eyebrow" tone="onAccentSecondary">
        Best cost per wear
      </Text>
      <View className="mt-3 flex-row items-center gap-3.5">
        <View
          ref={thumb}
          collapsable={false}
          className="items-center justify-center rounded-[18px]"
          style={{ width: 78, height: 86, backgroundColor: withAlpha(colors.onAccentSecondary, 0.14) }}
        >
          <Cutout uri={best.item.thumbUri} width={58} height={66} />
        </View>
        <View className="min-w-0 flex-1">
          <Text variant="display1" tone="onAccentSecondary">
            {money(best.perWear)}
          </Text>
          <Text variant="bodySm" weight="semibold" tone="onAccentSecondary" className="mt-1" numberOfLines={2}>
            {best.item.name} · {wears(best.item.wearCount)}
          </Text>
          {then ? (
            <Text variant="caption" tone="onAccentSecondary" className="mt-0.5">
              Then {then}
            </Text>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

/** The Me hub's Insights (Me.dc.html). Every number comes from compute.ts. */
export function InsightsSection({ now }: { now: Date }) {
  const preferred = usePreferences((s) => s.currency);
  const { items, wear, loaded } = useInsights(now);

  if (!loaded) {
    return (
      <View className="gap-3" accessibilityLabel="Loading insights">
        <Skeleton height={186} radius={28} />
        <Skeleton height={330} radius={28} />
        <Skeleton height={240} radius={28} />
      </View>
    );
  }
  if (!items.some((i) => i.status !== 'archived')) {
    return (
      <EmptyState
        illustration="shelf"
        title="Insights grow with your closet"
        body="Add a few pieces and you’ll see your palette, what you really wear and what each wear costs."
        actionLabel="Add a piece"
        onAction={() => router.push('/add')}
      />
    );
  }

  const currency = mainCurrency(items, preferred);
  const spending = spendingByMonth(items, now, currency);
  const picks = bestCostPerWear(items, currency);
  const priced = items.some((i) => (i.price ?? 0) > 0);
  return (
    <View className="gap-3">
      <WornLatelyCard data={{ items, wear }} now={now} />
      <PaletteCard items={items} />
      <CategoryCard items={items} />
      <WornRankCard items={items} now={now} />
      <CostPerWearCard picks={picks} currency={currency} />
      {priced ? (
        <SpendingCard spending={spending} currency={currency} />
      ) : (
        <Card tone="tinted" radius="lg">
          <Text variant="bodySm" tone="muted">
            Add prices and purchase dates to your pieces to see spending and cost per wear.
          </Text>
        </Card>
      )}
    </View>
  );
}
