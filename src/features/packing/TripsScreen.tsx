import { router } from 'expo-router';
import { Check, ChevronRight, Plus } from 'lucide-react-native';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AnimatedPressable,
  BackHeader,
  Button,
  EmptyState,
  IconButton,
  ProgressRing,
  Skeleton,
  Text,
} from '@/components/ui';
import { tripWhen } from '@/features/today/TripCard';
import { useCurrentDay } from '@/features/today/useCurrentDay';
import { toDayKey } from '@/lib/dates';
import { useTheme } from '@/theme/ThemeProvider';

import { datesLine } from './list';
import { useTrips, type TripWithProgress } from './usePacking';

const newTrip = () => router.push({ pathname: '/trip/[id]', params: { id: 'new' } });

function TripRow({ trip, now, past }: { trip: TripWithProgress; now: Date; past?: boolean }) {
  const { colors } = useTheme();
  const share = trip.total > 0 ? trip.packed / trip.total : 0;
  const packed = trip.total === 0 ? 'Nothing on the list yet' : `${trip.packed} of ${trip.total} packed`;
  const when = past ? null : tripWhen(trip, now);
  return (
    <AnimatedPressable
      accessibilityLabel={[trip.name, when, datesLine(trip), packed].filter(Boolean).join('. ')}
      accessibilityHint="Opens the packing list"
      onPress={() => router.push({ pathname: '/packing/[id]', params: { id: trip.id } })}
      scaleTo={0.98}
      className="flex-row items-center gap-3.5 rounded-[24px] border border-line bg-surface p-4"
      style={{ opacity: past ? 0.75 : 1 }}
    >
      <ProgressRing share={share} size={52} thickness={6}>
        {share >= 1 ? (
          <Check size={20} color={colors.accentSecondary} strokeWidth={2.6} />
        ) : (
          <Text variant="caption" weight="bold" tone="ink" maxFontSizeMultiplier={1.1}>
            {Math.round(share * 100)}%
          </Text>
        )}
      </ProgressRing>
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-baseline gap-2">
          <Text variant="title2" numberOfLines={1} className="shrink">
            {trip.name}
          </Text>
          {when ? (
            <Text variant="caption" weight="semibold" tone="accent">
              {when}
            </Text>
          ) : null}
        </View>
        <Text variant="caption" numberOfLines={1}>
          {datesLine(trip)}
        </Text>
        <Text variant="caption" weight="semibold" numberOfLines={1}>
          {packed}
        </Text>
      </View>
      <ChevronRight size={18} color={colors.muted} />
    </AnimatedPressable>
  );
}

/** Me → Packing: every trip, soonest first. */
export function TripsScreen() {
  const insets = useSafeAreaInsets();
  const now = useCurrentDay();
  const today = toDayKey(now);
  const { data: trips, loaded } = useTrips();
  const coming = trips.filter((t) => t.endDate >= today);
  const past = trips.filter((t) => t.endDate < today).reverse();

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top + 8 }}>
      <BackHeader
        title="Packing"
        trailing={<IconButton icon={Plus} variant="inverse" accessibilityLabel="New trip" onPress={newTrip} />}
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: insets.bottom + 24 }}>
        {!loaded ? (
          <View className="gap-2.5" accessibilityLabel="Loading">
            <Skeleton height={88} radius={24} />
            <Skeleton height={88} radius={24} />
          </View>
        ) : trips.length === 0 ? (
          <EmptyState
            title="Where to next?"
            body="Add a trip and get a packing list that knows the forecast and what’s in your closet."
            actionLabel="New trip"
            actionIcon={Plus}
            onAction={newTrip}
          />
        ) : (
          <>
            <View className="gap-2.5">
              {coming.map((t) => (
                <TripRow key={t.id} trip={t} now={now} />
              ))}
            </View>
            {coming.length === 0 ? (
              <View className="items-start gap-3 rounded-md bg-surface-tinted p-4">
                <Text variant="bodySm" tone="muted">
                  No trips coming up.
                </Text>
                <Button label="New trip" size="sm" icon={Plus} onPress={newTrip} />
              </View>
            ) : null}
            {past.length > 0 ? (
              <View className="mt-7 gap-2.5">
                <Text variant="eyebrow">Been and back</Text>
                {past.map((t) => (
                  <TripRow key={t.id} trip={t} now={now} past />
                ))}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
