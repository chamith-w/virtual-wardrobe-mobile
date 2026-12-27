import { FlashList } from '@shopify/flash-list';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { router } from 'expo-router';
import { RotateCcw } from 'lucide-react-native';
import { memo, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackHeader, Button, Chip, Cutout, EmptyState, Skeleton, Text } from '@/components/ui';
import { db } from '@/db/client';
import { useLiveData } from '@/db/live';
import { items, type Item } from '@/db/schema';
import type { ArchiveReason } from '@/features/items/catalog';
import { restoreItem } from '@/features/items/statusService';
import { useCurrentDay } from '@/features/today/useCurrentDay';
import { formatRelativeDay } from '@/lib/dates';
import { toast } from '@/store/toast';

const columns = {
  id: items.id,
  name: items.name,
  thumbUri: items.thumbUri,
  archivedReason: items.archivedReason,
  archivedNote: items.archivedNote,
  statusChangedAt: items.statusChangedAt,
  wearCount: items.wearCount,
};
type ArchivedPiece = Pick<Item, keyof typeof columns>;

const REASON_LABEL: Record<ArchiveReason, string> = { donated: 'Donated', sold: 'Sold', discarded: 'Discarded' };

function useArchivedPieces() {
  return useLiveData(
    () =>
      db
        .select(columns)
        .from(items)
        .where(and(isNull(items.deletedAt), eq(items.status, 'archived')))
        .orderBy(desc(items.statusChangedAt)),
    [items],
    [],
    [] as ArchivedPiece[],
  );
}

const ArchivedRow = memo(function ArchivedRow({ piece, now }: { piece: ArchivedPiece; now: Date }) {
  const reason = piece.archivedReason ? REASON_LABEL[piece.archivedReason] : 'Archived';
  const when = piece.statusChangedAt ? ` ${formatRelativeDay(piece.statusChangedAt, now).toLowerCase()}` : '';
  return (
    <View className="mb-2.5 flex-row items-center gap-3.5 rounded-md border border-line bg-surface p-3">
      <View className="items-center justify-center rounded-[16px] bg-surface-tinted" style={{ width: 60, height: 66 }}>
        <Cutout uri={piece.thumbUri} width={44} height={50} desaturate={0.5} />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text variant="body" weight="semibold" numberOfLines={1}>
          {piece.name}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {reason}
          {when} · worn {piece.wearCount}×
        </Text>
        {piece.archivedNote ? (
          <Text variant="caption" numberOfLines={2}>
            “{piece.archivedNote}”
          </Text>
        ) : null}
      </View>
      <Button
        label="Restore"
        size="sm"
        variant="secondary"
        icon={RotateCcw}
        className="self-center"
        accessibilityLabel={`Restore ${piece.name}`}
        haptic="none"
        onPress={() => {
          if (restoreItem(piece.id)?.ok) toast(`${piece.name} is back in your wardrobe`);
          else toast('That couldn’t be restored', 'info');
        }}
      />
    </View>
  );
});

type Filter = 'all' | ArchiveReason;

/** Me → Donated & sold: every piece that left, why, and the way back. */
export function ArchivedScreen() {
  const insets = useSafeAreaInsets();
  const now = useCurrentDay();
  const { data, loaded } = useArchivedPieces();
  const [filter, setFilter] = useState<Filter>('all');
  const countOf = (reason: ArchiveReason) => data.filter((p) => p.archivedReason === reason).length;
  const reasons = (Object.keys(REASON_LABEL) as ArchiveReason[]).filter((r) => countOf(r) > 0);
  // The last piece of a kind was restored: fall back to showing everything.
  const active: Filter = filter !== 'all' && reasons.includes(filter) ? filter : 'all';
  const shown = active === 'all' ? data : data.filter((p) => p.archivedReason === active);

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top + 8 }}>
      <BackHeader title="Donated & sold" />
      {!loaded ? (
        <View className="gap-2.5 px-5 pt-6" accessibilityLabel="Loading">
          <Skeleton height={90} radius={20} />
          <Skeleton height={90} radius={20} />
        </View>
      ) : data.length === 0 ? (
        <View className="px-5 pt-8">
          <EmptyState
            title="Nothing has left yet"
            body="Pieces you donate, sell or discard are kept here, so you can see where they went or bring one back."
            actionLabel="Open declutter"
            onAction={() => router.push('/declutter')}
          />
        </View>
      ) : (
        <FlashList
          data={shown}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => <ArchivedRow piece={item} now={now} />}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
          ListHeaderComponent={
            <View className="gap-3.5 pb-4">
              <Text variant="bodySm" tone="muted">
                Their wears and what they cost still count in Insights. Restore one and it goes back where it was.
              </Text>
              {reasons.length > 1 ? (
                <View className="flex-row flex-wrap gap-2">
                  <Chip label="All" count={data.length} selected={active === 'all'} onPress={() => setFilter('all')} />
                  {reasons.map((r) => (
                    <Chip
                      key={r}
                      label={REASON_LABEL[r]}
                      count={countOf(r)}
                      selected={active === r}
                      onPress={() => setFilter(r)}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          }
        />
      )}
    </View>
  );
}
