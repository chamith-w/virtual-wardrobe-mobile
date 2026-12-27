import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { Camera, ChevronRight, Link2, PencilLine, Plus, type LucideIcon } from 'lucide-react-native';
import { memo, useRef, type RefObject } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AnimatedPressable,
  BackHeader,
  Cutout,
  EmptyState,
  IconButton,
  Sheet,
  Skeleton,
  Text,
  type SheetRef,
} from '@/components/ui';
import type { WishlistEntry } from '@/db/schema';
import { formatMoney } from '@/features/items/stats';
import { piecesThatPair } from '@/features/suggestions/pairs';
import { useLookItems } from '@/features/suggestions/useLookItems';
import { useTheme } from '@/theme/ThemeProvider';

import { useWishlist } from './data';

const GAP = 10;

/** How many owned pieces it goes with, or null when it's missing a category or a colour. */
function pairsLabel(count: number | null): string {
  if (count === null) return 'Add a colour to see pairs';
  if (count === 0) return 'Pairs with nothing yet';
  return `Pairs with ${count} ${count === 1 ? 'piece' : 'pieces'} you own`;
}

const WishCard = memo(function WishCard({
  wish,
  pairs,
  width,
}: {
  wish: WishlistEntry;
  pairs: number | null;
  width: number;
}) {
  const { colors } = useTheme();
  const price = wish.price !== null ? formatMoney(wish.price, wish.currency) : null;
  const label = pairsLabel(pairs);
  return (
    <AnimatedPressable
      accessibilityLabel={[wish.name, price, label].filter(Boolean).join('. ')}
      onPress={() => router.push({ pathname: '/wish/[id]', params: { id: wish.id } })}
      scaleTo={0.97}
      hitSlop={0}
      className="rounded-[22px] border border-line bg-surface p-2"
      style={{ width, marginBottom: GAP }}
    >
      <View className="items-center justify-center rounded-[16px] bg-surface-tinted" style={{ height: 156 }}>
        {wish.imageUri ? (
          <Cutout uri={wish.imageUri} width={width * 0.6} height={118} />
        ) : (
          <PencilLine size={24} color={colors.faint} strokeWidth={1.6} />
        )}
        {price ? (
          <View className="absolute left-2 top-2 rounded-pill bg-surface px-2 py-1">
            <Text variant="caption" weight="bold" tone="ink" style={{ fontSize: 11, lineHeight: 14 }}>
              {price}
            </Text>
          </View>
        ) : null}
      </View>
      <Text variant="bodySm" weight="semibold" numberOfLines={1} className="mx-1.5 mt-2.5">
        {wish.name}
      </Text>
      <Text
        variant="caption"
        weight="semibold"
        tone={pairs ? 'success' : 'muted'}
        numberOfLines={2}
        className="mx-1.5 mb-1.5 mt-1"
      >
        {label}
      </Text>
    </AnimatedPressable>
  );
});

const WAYS: { label: string; hint: string; icon: LucideIcon; open: () => void }[] = [
  {
    label: 'From a link',
    hint: 'Paste a shop’s page',
    icon: Link2,
    open: () => router.push({ pathname: '/wish/[id]', params: { id: 'new', from: 'link' } }),
  },
  {
    label: 'With a photo',
    hint: 'Snap it in the shop, or use a screenshot',
    icon: Camera,
    open: () => router.push({ pathname: '/add', params: { to: 'wishlist' } }),
  },
  {
    label: 'Just write it down',
    hint: 'A name is enough',
    icon: PencilLine,
    open: () => router.push({ pathname: '/wish/[id]', params: { id: 'new' } }),
  },
];

function AddWishSheet({ ref }: { ref: RefObject<SheetRef | null> }) {
  const { colors } = useTheme();
  return (
    <Sheet ref={ref} eyebrow="Wishlist" title="Add a wish">
      {WAYS.map(({ label, hint, icon: Icon, open }) => (
        <AnimatedPressable
          key={label}
          accessibilityLabel={`${label}. ${hint}`}
          onPress={() => {
            ref.current?.dismiss();
            open();
          }}
          scaleTo={0.98}
          className="min-h-[64px] flex-row items-center gap-3.5 border-b border-line py-2"
        >
          <View className="h-11 w-11 items-center justify-center rounded-[14px] bg-surface-tinted">
            <Icon size={20} color={colors.ink} strokeWidth={1.8} />
          </View>
          <View className="flex-1">
            <Text variant="body" weight="medium">
              {label}
            </Text>
            <Text variant="caption">{hint}</Text>
          </View>
          <ChevronRight size={18} color={colors.muted} />
        </AnimatedPressable>
      ))}
    </Sheet>
  );
}

/** Me → Wishlist: what you're after, and how well it would fit in. */
export function WishlistScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { data: wishes, loaded } = useWishlist();
  const { items } = useLookItems();
  const addSheet = useRef<SheetRef>(null);
  const card = Math.floor((width - 40 - GAP) / 2);
  const pairsOf = (w: WishlistEntry) =>
    w.category && w.colors.length > 0 ? piecesThatPair({ category: w.category, colors: w.colors }, items).length : null;

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top + 8 }}>
      <BackHeader
        title="Wishlist"
        trailing={
          <IconButton
            icon={Plus}
            variant="inverse"
            accessibilityLabel="Add a wish"
            onPress={() => addSheet.current?.present()}
          />
        }
      />
      {!loaded ? (
        <View className="flex-row px-5 pt-6" style={{ gap: GAP }} accessibilityLabel="Loading">
          <Skeleton height={230} width={card} radius={22} />
          <Skeleton height={230} width={card} radius={22} />
        </View>
      ) : wishes.length === 0 ? (
        <View className="px-5 pt-8">
          <EmptyState
            title="Nothing on your list"
            body="Save something you’re eyeing and see how many pieces you own would go with it, before you buy."
            actionLabel="Add a wish"
            actionIcon={Plus}
            onAction={() => addSheet.current?.present()}
          />
        </View>
      ) : (
        <FlashList
          data={wishes}
          numColumns={2}
          keyExtractor={(w) => w.id}
          renderItem={({ item }) => <WishCard wish={item} pairs={pairsOf(item)} width={card} />}
          extraData={items}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: insets.bottom + 24 }}
        />
      )}
      <AddWishSheet ref={addSheet} />
    </View>
  );
}
