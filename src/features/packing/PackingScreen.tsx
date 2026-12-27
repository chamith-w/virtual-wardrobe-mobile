import { router } from 'expo-router';
import { Check, Plus, Shirt } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AnimatedPressable,
  BackHeader,
  Button,
  Cutout,
  EmptyState,
  ProgressRing,
  Skeleton,
  Text,
  type SheetRef,
} from '@/components/ui';
import type { Trip } from '@/db/schema';
import { useListMotion } from '@/features/laundry/listMotion';
import { OutfitThumb } from '@/features/outfits/OutfitThumb';
import { useOutfitList, type OutfitSummary } from '@/features/outfits/useOutfits';
import { PickOutfitSheet } from '@/features/planner/PickOutfitSheet';
import { PiecePickerSheet } from '@/features/planner/PiecePickerSheet';
import { usePlans } from '@/features/planner/usePlannerData';
import type { LookItem } from '@/features/suggestions/useLookItems';
import { useCurrentDay } from '@/features/today/useCurrentDay';
import { formatWeekdayDay, fromDayKey, toDayKey, type DayKey } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { usePreferences } from '@/store/preferences';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/ThemeProvider';

import { ForecastStrip } from './ForecastStrip';
import { LineSheet } from './LineSheet';
import { datesLine, daysOf, departureLine, packProgress, packSections, type PackLine } from './list';
import { addToTrip, removeOutfitFromTrip, setAllPacked, updateLine } from './mutations';
import { suggestPacking, type PackAdvice } from './suggest';
import { useTrip, useTripForecast } from './usePacking';

const editTrip = (id: string) => router.push({ pathname: '/trip/[id]', params: { id } });

function ProgressCard({
  lines,
  leaving,
  onAll,
}: {
  lines: readonly PackLine<LookItem>[];
  leaving: string;
  onAll: (packed: boolean) => void;
}) {
  const { total, packed } = packProgress(lines);
  const left = total - packed;
  const line =
    total === 0
      ? `${leaving.charAt(0).toUpperCase()}${leaving.slice(1)}`
      : left === 0
        ? 'All packed. Bon voyage!'
        : `${left} still to pack · ${leaving}`;
  return (
    <View className="flex-row items-center gap-4 rounded-[26px] border border-line bg-surface p-4">
      <ProgressRing share={total > 0 ? packed / total : 0} size={80} thickness={9} />
      <View className="min-w-0 flex-1">
        <View
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={`${total === 0 ? 'Nothing on the list yet' : `${packed} of ${total} packed`}. ${line}`}
        >
          {total === 0 ? (
            <Text variant="display3">Nothing on the list yet</Text>
          ) : (
            <Text variant="display2">
              {packed}
              <Text variant="display3" tone="muted" style={{ fontSize: 20 }}>
                {' '}
                / {total}
              </Text>
            </Text>
          )}
          <Text variant="bodySm" tone="muted" className="mt-1">
            {line}
          </Text>
        </View>
        {total > 0 ? (
          <Button
            label={left === 0 ? 'Untick everything' : 'Tick everything'}
            size="sm"
            variant="secondary"
            className="mt-3"
            onPress={() => onAll(left > 0)}
          />
        ) : null}
      </View>
    </View>
  );
}

function AdviceCard({ advice, onAdd }: { advice: PackAdvice<LookItem>; onAdd: (piece: LookItem) => void }) {
  const motion = useListMotion();
  return (
    <View className="rounded-[26px] bg-accent-soft p-4">
      <Text variant="eyebrow" tone="accent">
        Suggested for this trip
      </Text>
      <Text variant="title2" className="mt-2">
        {advice.headline}
      </Text>
      <Text variant="caption" tone="ink" className="mt-1">
        {advice.targetsLine}
      </Text>
      {advice.pieces.length > 0 ? (
        <View className="mt-3 gap-2">
          {advice.pieces.map(({ item, reason }) => (
            <Animated.View
              key={item.id}
              exiting={motion.exiting}
              layout={motion.layout}
              className="flex-row items-center gap-3 rounded-[18px] bg-surface p-2"
            >
              <View className="h-[50px] w-[46px] items-center justify-center rounded-[12px] bg-surface-tinted">
                <Cutout uri={item.thumbUri} width={34} height={38} />
              </View>
              <View className="min-w-0 flex-1">
                <Text variant="bodySm" weight="semibold" numberOfLines={1}>
                  {item.name}
                </Text>
                <Text variant="caption" numberOfLines={2}>
                  {reason}
                </Text>
              </View>
              <Button
                label="Add"
                size="sm"
                className="self-center"
                accessibilityLabel={`Add ${item.name}`}
                onPress={() => onAdd(item)}
              />
            </Animated.View>
          ))}
        </View>
      ) : (
        <Text variant="bodySm" className="mt-3">
          The list covers it.
        </Text>
      )}
    </View>
  );
}

type TripLook = { key: string; day: DayKey | null; outfit: OutfitSummary; onList: boolean };

/** Outfits planned on the trip's days (tap to pack or unpack them), then any others on the list. */
function OutfitStrip({ looks, onToggle }: { looks: readonly TripLook[]; onToggle: (look: TripLook) => void }) {
  const { colors } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -20 }}
      contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}
    >
      {looks.map((look) => {
        const day = look.day ? formatWeekdayDay(fromDayKey(look.day)) : 'Any day';
        return (
          <AnimatedPressable
            key={look.key}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: look.onList }}
            accessibilityLabel={`${look.outfit.name}, ${day}`}
            accessibilityHint={look.onList ? 'Takes it off the packing list' : 'Adds its pieces to the packing list'}
            onPress={() => onToggle(look)}
            scaleTo={0.96}
            style={{ width: 128 }}
          >
            <OutfitThumb outfit={look.outfit} width={128} height={140} />
            <View
              className={[
                'absolute right-2 top-2 h-7 w-7 items-center justify-center rounded-pill',
                look.onList ? 'bg-accent-secondary' : 'border border-line-strong bg-surface',
              ].join(' ')}
            >
              {look.onList ? (
                <Check size={16} color={colors.onAccentSecondary} strokeWidth={2.6} />
              ) : (
                <Plus size={16} color={colors.ink} strokeWidth={2.2} />
              )}
            </View>
            <Text variant="caption" weight="bold" tone="ink" className="mt-2">
              {day}
            </Text>
            <Text variant="caption" numberOfLines={1}>
              {look.outfit.name}
            </Text>
          </AnimatedPressable>
        );
      })}
    </ScrollView>
  );
}

function PackRow({ line, onToggle, onEdit }: { line: PackLine<LookItem>; onToggle: () => void; onEdit: () => void }) {
  const { colors } = useTheme();
  const { piece, packed, quantity } = line;
  return (
    <View className="flex-row items-center border-b border-line">
      <AnimatedPressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: packed }}
        accessibilityLabel={quantity > 1 ? `${piece.name}, ${quantity}` : piece.name}
        haptic="none"
        onPress={onToggle}
        scaleTo={0.985}
        hitSlop={0}
        className="min-h-[66px] flex-1 flex-row items-center gap-3 py-2"
      >
        <View
          className={[
            'h-7 w-7 items-center justify-center rounded-pill',
            packed ? 'bg-accent-secondary' : 'border-[1.5px] border-line-strong',
          ].join(' ')}
        >
          {packed ? <Check size={16} color={colors.onAccentSecondary} strokeWidth={3} /> : null}
        </View>
        <View
          className="h-[50px] w-[46px] items-center justify-center rounded-[12px] border border-line bg-surface"
          style={{ opacity: packed ? 0.55 : 1 }}
        >
          <Cutout uri={piece.thumbUri} width={34} height={38} />
        </View>
        <Text
          variant="bodySm"
          weight="semibold"
          numberOfLines={2}
          tone={packed ? 'muted' : 'ink'}
          className={['flex-1', packed ? 'line-through' : ''].join(' ')}
        >
          {piece.name}
        </Text>
      </AnimatedPressable>
      <AnimatedPressable
        accessibilityLabel={`${piece.name}: change how many or take it off`}
        onPress={onEdit}
        hitSlop={0}
        className="h-11 min-w-[44px] items-center justify-center"
      >
        <View className="rounded-pill bg-surface-tinted px-2.5 py-1">
          <Text variant="caption" weight="semibold" tone="ink">
            ×{quantity}
          </Text>
        </View>
      </AnimatedPressable>
    </View>
  );
}

function TripView({ trip, data }: { trip: Trip; data: ReturnType<typeof useTrip> }) {
  const insets = useSafeAreaInsets();
  const now = useCurrentDay();
  const today = toDayKey(now);
  const unit = usePreferences((s) => s.temperatureUnit);
  const { rows, lines, items } = data;
  const forecast = useTripForecast(trip, today);
  const days = forecast.state === 'ready' ? forecast.days : null;
  const { outfits } = useOutfitList();
  const { plans } = usePlans(trip.startDate, trip.endDate);
  const [editing, setEditing] = useState<string | null>(null);
  const pieceSheet = useRef<SheetRef>(null);
  const outfitSheet = useRef<SheetRef>(null);
  const lineSheet = useRef<SheetRef>(null);

  const over = trip.endDate < today;
  const listed = new Set(rows.flatMap((r) => r.outfitId ?? []));
  const advice = suggestPacking({
    trip,
    latitude: trip.latitude,
    forecast: days ?? [],
    packed: lines.map((l) => ({ ...l.piece, quantity: l.quantity })),
    items,
    unit,
  });

  const byOutfit = new Map(outfits.map((o) => [o.id, o]));
  const planned: TripLook[] = daysOf(trip).flatMap((day) => {
    const outfit = byOutfit.get(plans.get(day)?.outfitId ?? '');
    return outfit ? [{ key: day, day, outfit, onList: listed.has(outfit.id) }] : [];
  });
  const others: TripLook[] = [...listed].flatMap((id) => {
    const outfit = byOutfit.get(id);
    return outfit && !planned.some((p) => p.outfit.id === id) ? [{ key: id, day: null, outfit, onList: true }] : [];
  });
  const looks = [...planned, ...others];

  const add = (what: { itemIds?: string[]; outfitIds?: string[] }, name: string) => {
    const added = addToTrip(trip.id, what);
    haptics.dropSuccess();
    toast(added > 0 ? `${name} added` : `${name} is already on the list`, added > 0 ? 'success' : 'info');
  };
  const toggle = (line: PackLine<LookItem>) => {
    const { total, packed } = packProgress(lines);
    const finishes = !line.packed && packed + line.quantity === total;
    updateLine(trip.id, line, { packed: !line.packed });
    if (finishes) haptics.outfitSaved();
    else haptics.tap();
  };
  const planOutfits = () => router.navigate({ pathname: '/planner', params: { day: trip.startDate } });

  return (
    <>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: insets.bottom + 28 }}>
        <Text variant="eyebrow">Packing list</Text>
        <Text variant="display1" className="mt-2" accessibilityRole="header">
          {trip.name}
        </Text>
        <Text variant="bodySm" tone="muted" className="mt-1.5">
          {datesLine(trip)}
          {trip.destination.startsWith(trip.name) ? '' : ` · ${trip.destination}`}
        </Text>

        <View className="mt-4 gap-3">
          <ForecastStrip
            forecast={forecast}
            rainyDays={advice.weather?.rainyDays ?? []}
            tripDays={daysOf(trip).filter((d) => d >= today).length}
            over={over}
            onRetry={forecast.retry}
            onEdit={() => editTrip(trip.id)}
          />
          <ProgressCard
            lines={lines}
            leaving={departureLine(trip, now)}
            onAll={(packed) => {
              setAllPacked(trip.id, lines, packed);
              if (packed) haptics.outfitSaved();
            }}
          />
          {over || forecast.state === 'loading' ? null : (
            <AdviceCard advice={advice} onAdd={(piece) => add({ itemIds: [piece.id] }, piece.name)} />
          )}
        </View>

        {over && looks.length === 0 ? null : (
          <>
            <View className="mb-1.5 mt-6 flex-row items-center justify-between">
              <Text variant="display3" style={{ fontSize: 24, lineHeight: 29 }} accessibilityRole="header">
                Outfits
              </Text>
              {over ? null : (
                <Button
                  label="Plan outfits"
                  accessibilityLabel="Plan outfits for this trip"
                  variant="ghost"
                  size="sm"
                  className="-mr-3"
                  onPress={planOutfits}
                />
              )}
            </View>
            {looks.length > 0 ? (
              <OutfitStrip
                looks={looks}
                onToggle={(look) => {
                  if (look.onList) removeOutfitFromTrip(trip.id, look.outfit.id);
                  else add({ outfitIds: [look.outfit.id] }, look.outfit.name);
                }}
              />
            ) : (
              <Text variant="bodySm" tone="muted">
                Plan an outfit on any of these days and it shows up here, ready to pack in one tap.
              </Text>
            )}
          </>
        )}

        {packSections(lines).map((section) => (
          <View key={section.group} className="mt-6">
            <View className="flex-row items-baseline justify-between">
              <Text variant="eyebrow" accessibilityRole="header">
                {section.label}
              </Text>
              <Text variant="caption" weight="semibold">
                {section.progress.packed} of {section.progress.total} packed
              </Text>
            </View>
            {section.lines.map((line) => (
              <PackRow
                key={line.piece.id}
                line={line}
                onToggle={() => toggle(line)}
                onEdit={() => {
                  setEditing(line.piece.id);
                  lineSheet.current?.present();
                }}
              />
            ))}
          </View>
        ))}

        <View className="mt-6 flex-row gap-2.5">
          {[
            { label: 'Add pieces', icon: Plus, sheet: pieceSheet },
            { label: 'Add an outfit', icon: Shirt, sheet: outfitSheet },
          ].map(({ label, icon: Icon, sheet }) => (
            <AddButton key={label} label={label} icon={Icon} onPress={() => sheet.current?.present()} />
          ))}
        </View>
      </ScrollView>

      <PiecePickerSheet
        ref={pieceSheet}
        eyebrow={trip.name}
        title="Add pieces"
        prompt="Pick what to pack"
        candidates={items.filter((i) => !lines.some((l) => l.piece.id === i.id))}
        onAdd={(ids) => {
          pieceSheet.current?.dismiss();
          add({ itemIds: ids }, ids.length === 1 ? '1 piece' : `${ids.length} pieces`);
        }}
      />
      <PickOutfitSheet
        ref={outfitSheet}
        eyebrow={trip.name}
        title="Pack an outfit"
        outfits={outfits.filter((o) => !listed.has(o.id))}
        onPick={(o) => {
          outfitSheet.current?.dismiss();
          add({ outfitIds: [o.id] }, o.name);
        }}
      />
      <LineSheet
        ref={lineSheet}
        tripId={trip.id}
        line={lines.find((l) => l.piece.id === editing)}
        outfitNames={new Map(outfits.map((o) => [o.id, o.name]))}
      />
    </>
  );
}

function AddButton({ label, icon: Icon, onPress }: { label: string; icon: typeof Plus; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <AnimatedPressable
      accessibilityLabel={label}
      onPress={onPress}
      scaleTo={0.97}
      className="h-14 flex-1 flex-row items-center justify-center gap-2 rounded-md border-[1.5px] border-dashed border-line-strong"
    >
      <Icon size={18} color={colors.accentText} strokeWidth={2} />
      <Text variant="bodySm" weight="semibold" tone="accent">
        {label}
      </Text>
    </AnimatedPressable>
  );
}

/** One trip (Packing.dc.html): its weather, what to bring, and what's in the bag. */
export function PackingScreen({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const data = useTrip(id);
  const { trip, loaded } = data;
  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top + 8 }}>
      <BackHeader
        fallback="/packing"
        trailing={
          trip ? (
            <Button
              label="Edit trip"
              size="sm"
              variant="secondary"
              className="self-center"
              onPress={() => editTrip(trip.id)}
            />
          ) : null
        }
      />
      {!loaded ? (
        <View className="gap-3 px-5 pt-6" accessibilityLabel="Loading">
          <Skeleton height={52} width="55%" radius={14} />
          <Skeleton height={116} radius={18} />
          <Skeleton height={112} radius={26} />
        </View>
      ) : trip ? (
        <TripView key={trip.id} trip={trip} data={data} />
      ) : (
        <View className="px-5 pt-8">
          <EmptyState
            title="This trip is gone"
            body="It may have been deleted."
            actionLabel="See your trips"
            onAction={() => router.replace('/packing')}
          />
        </View>
      )}
    </View>
  );
}
