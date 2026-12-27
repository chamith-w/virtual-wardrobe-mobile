import { and, isNull, min, ne } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router } from 'expo-router';
import {
  Archive,
  Heart,
  Luggage,
  Moon,
  PackageOpen,
  Repeat2,
  RefreshCw,
  Sun,
  WashingMachine,
} from 'lucide-react-native';
import { useRef } from 'react';
import { View } from 'react-native';

import { HangerIcon } from '@/components/illustrations/Glyphs';
import { IconButton, Screen, Text, type SheetRef } from '@/components/ui';
import { db } from '@/db/client';
import { items } from '@/db/schema';
import { InsightsSection } from '@/features/insights/InsightsSection';
import { useOutPieces } from '@/features/laundry/useOutPieces';
import { useUpcomingTrips } from '@/features/planner/usePlannerData';
import { rotationHint, RotationSheet } from '@/features/rotation/RotationSheet';
import { useRotation } from '@/features/rotation/useRotation';
import { tripWhen } from '@/features/today/TripCard';
import { useCurrentDay } from '@/features/today/useCurrentDay';
import { useForgottenCount, useStatusCounts, useWardrobes } from '@/features/wardrobe/useWardrobeSummary';
import { useWishlist } from '@/features/wishlist/data';
import { formatMonthTitle, toDayKey } from '@/lib/dates';
import { useTheme } from '@/theme/ThemeProvider';

import { HubTile } from './HubTile';
import { SettingsSection } from './SettingsSection';

const pieces = (n: number) => `${n} ${n === 1 ? 'piece' : 'pieces'}`;

/** "Nadia, Jo", or "Nadia, Jo +2". */
function borrowers(lent: readonly { lentTo: string | null }[]): string {
  const names = [...new Set(lent.flatMap((p) => p.lentTo?.trim() || []))];
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');
}

function useClosetSince(): Date | null {
  const { data } = useLiveQuery(
    db
      .select({ at: min(items.createdAt) })
      .from(items)
      .where(and(isNull(items.deletedAt), ne(items.status, 'archived'))),
  );
  return data[0]?.at ?? null;
}

/** Me (Me.dc.html): the closet's tools, what it says about you, and settings. */
export function MeScreen() {
  const { isDark, setPreference } = useTheme();
  const now = useCurrentDay();
  const counts = useStatusCounts();
  const wardrobes = useWardrobes();
  const since = useClosetSince();
  const { worn, pile, cleaner, lent } = useOutPieces();
  const forgotten = useForgottenCount(now);
  const { data: trips } = useUpcomingTrips(toDayKey(now));
  const { data: wishes } = useWishlist();
  const rotation = useRotation(now);
  const rotationSheet = useRef<SheetRef>(null);

  const trip = trips[0];
  const who = borrowers(lent);
  const ready = cleaner.filter((p) => p.readyAt && p.readyAt <= now).length;
  const icon = { size: 20, strokeWidth: 1.8 } as const;

  return (
    <Screen className="px-5">
      <View className="mt-2 flex-row items-center gap-3">
        <View className="min-w-0 flex-1">
          <Text variant="display1" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
            Your closet
          </Text>
          <Text variant="caption" weight="semibold" className="mt-1">
            {pieces(counts.total)} · {wardrobes.length} {wardrobes.length === 1 ? 'wardrobe' : 'wardrobes'}
            {since ? ` · since ${formatMonthTitle(since)}` : ''}
          </Text>
        </View>
        <IconButton
          icon={isDark ? Sun : Moon}
          accessibilityLabel={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          onPress={() => setPreference(isDark ? 'light' : 'dark')}
        />
      </View>

      <View className="mt-5 flex-row flex-wrap gap-2.5">
        <HubTile
          title="Laundry"
          hint={
            pile.length > 0
              ? `${pile.length} in the basket`
              : worn.length > 0
                ? `${worn.length} worn, to sort`
                : 'Basket’s empty'
          }
          tint="secondary"
          icon={(color) => <WashingMachine {...icon} color={color} />}
          onPress={() => router.push('/laundry')}
        />
        <HubTile
          title="Lent out"
          hint={lent.length > 0 ? [pieces(lent.length), who].filter(Boolean).join(' · ') : 'Nothing lent'}
          tint="accent"
          icon={(color) => <Repeat2 {...icon} color={color} />}
          onPress={() => router.push({ pathname: '/laundry', params: { tab: 'lent' } })}
        />
        <HubTile
          title="Dry cleaner"
          hint={
            cleaner.length === 0 ? 'Nothing there' : ready > 0 ? `${ready} ready to pick up` : pieces(cleaner.length)
          }
          icon={(color) => <HangerIcon size={20} color={color} />}
          onPress={() => router.push({ pathname: '/laundry', params: { tab: 'cleaner' } })}
        />
        <HubTile
          title="Declutter"
          hint={forgotten > 0 ? `${forgotten} to review` : 'Nothing to review'}
          tint="warning"
          icon={(color) => <Archive {...icon} color={color} />}
          onPress={() => router.push('/declutter')}
        />
        <HubTile
          title="Packing"
          hint={trip ? `${trip.name} · ${tripWhen(trip, now)}` : 'Plan a trip'}
          icon={(color) => <Luggage {...icon} color={color} />}
          onPress={() => router.push('/packing')}
        />
        <HubTile
          title="Wishlist"
          hint={wishes.length > 0 ? `${wishes.length} saved` : 'Save what you want'}
          icon={(color) => <Heart {...icon} color={color} />}
          onPress={() => router.push('/wishlist')}
        />
        <HubTile
          title="Rotate season"
          hint={rotationHint(rotation)}
          icon={(color) => <RefreshCw {...icon} color={color} />}
          onPress={() => rotationSheet.current?.present()}
        />
        <HubTile
          title="Donated & sold"
          hint={counts.archived > 0 ? pieces(counts.archived) : 'Nothing yet'}
          icon={(color) => <PackageOpen {...icon} color={color} />}
          onPress={() => router.push('/archived')}
        />
      </View>

      <Text variant="display3" accessibilityRole="header" className="mb-3 mt-8">
        Insights
      </Text>
      <InsightsSection now={now} />

      <Text variant="display3" accessibilityRole="header" className="mb-1 mt-8">
        Settings
      </Text>
      <SettingsSection now={now} pieceCount={counts.total} />

      <RotationSheet ref={rotationSheet} now={now} />
    </Screen>
  );
}
