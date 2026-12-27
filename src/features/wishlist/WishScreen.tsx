import { router } from 'expo-router';
import { ExternalLink, Heart, Pencil, ShoppingBag, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Cutout, EmptyState, IconButton, Skeleton, Text, useModalInset } from '@/components/ui';
import type { WishlistEntry } from '@/db/schema';
import type { Shot } from '@/features/add/flow';
import { useShotProcessing } from '@/features/add/useShotProcessing';
import { CATEGORY_LABEL } from '@/features/items/catalog';
import { DetailsScreen } from '@/features/items/details/DetailsScreen';
import type { DraftFields, ItemDraft } from '@/features/items/details/draft';
import { formatMoney } from '@/features/items/stats';
import { piecesThatPair } from '@/features/suggestions/pairs';
import { useLookItems } from '@/features/suggestions/useLookItems';
import { toItemColors } from '@/lib/color-extract';
import { haptics } from '@/lib/haptics';
import { newId } from '@/lib/ids';
import { usePreferences } from '@/store/preferences';
import { toast } from '@/store/toast';

import { buyWish, putWishBack, removeWish, saveWish, useWish, wishPicture } from './data';
import {
  boughtDraft,
  editWish,
  emptyWish,
  withPageDetails,
  wishDraftOf,
  type WishDraft,
  type WishFields,
} from './draft';
import { downloadPicture, fetchPageDetails } from './fetchPage';
import { cleanUrl, siteName } from './link';
import { WishForm, type LinkReader } from './WishForm';

const close = () => (router.canGoBack() ? router.back() : router.replace('/wishlist'));

/** Adds a wish by link or by hand, or edits one. A picture from the shop's page goes through the same cutout as a photo. */
function WishEditor({ wish, byLink, onDone }: { wish: WishlistEntry | null; byLink: boolean; onDone: () => void }) {
  const currency = usePreferences((s) => s.currency);
  const [draft, setDraft] = useState<WishDraft>(() => (wish ? wishDraftOf(wish, currency) : emptyWish(currency)));
  const [reading, setReading] = useState<LinkReader['state']>('idle');
  const [shot, setShot] = useState<Shot | null>(null);
  const [saving, setSaving] = useState(false);
  const { state: picture } = useShotProcessing(shot);

  const done = shot && picture.phase === 'done' ? picture : null;
  const detected = done ? toItemColors(done.colors) : [];
  // The picture's own colours, until some are chosen.
  const shown = draft.colors.length === 0 && detected.length > 0 ? editWish(draft, { colors: detected }) : draft;

  const read = async () => {
    const url = cleanUrl(draft.url);
    if (!url) {
      haptics.warning();
      setReading('not_a_link');
      return;
    }
    setReading('reading');
    try {
      const page = await fetchPageDetails(url);
      if (!page.title && !page.imageUrl && page.price === null) {
        setReading('failed');
        return;
      }
      setDraft((d) => withPageDetails(d, page));
      if (page.imageUrl) {
        const uri = await downloadPicture(page.imageUrl).catch(() => null);
        if (uri) setShot({ id: newId(), uri, width: 0, height: 0, source: 'library' });
      }
      haptics.statusChanged();
      setReading('read');
    } catch {
      haptics.warning();
      setReading('failed');
    }
  };

  const save = async (fields: WishFields) => {
    if (saving) return;
    setSaving(true);
    try {
      const image = done ? { photo: done.photo, cutout: done.cutout, keepOriginal: !done.cutout } : null;
      await saveWish(wish?.id ?? null, fields, image);
      if (wish) haptics.statusChanged();
      else haptics.itemAdded();
      toast(wish ? 'Saved' : `${fields.name} is on your wishlist`);
      onDone();
    } catch (error) {
      console.warn('[wishlist]', error);
      haptics.warning();
      toast('Couldn’t save it. Try again.', 'info');
      setSaving(false);
    }
  };

  const pictureUri = done
    ? (done.cutout?.cutoutUri ?? done.photo.uri)
    : wish?.imageUri
      ? wishPicture(wish.imageUri)
      : null;
  return (
    <WishForm
      title={wish ? 'Edit wish' : 'New wish'}
      leading={{ icon: X, label: 'Close without saving', onPress: onDone }}
      draft={shown}
      onChange={setDraft}
      pictureUri={pictureUri}
      pictureBusy={shot !== null && picture.phase !== 'done' && picture.phase !== 'error'}
      detected={detected}
      linkReader={byLink || wish?.url ? { state: reading, onRead: () => void read() } : undefined}
      onAddPhoto={wish ? undefined : () => router.replace({ pathname: '/add', params: { to: 'wishlist' } })}
      submitLabel={wish ? 'Save changes' : 'Save to wishlist'}
      submitting={saving}
      onSubmit={(fields) => void save(fields)}
    />
  );
}

/** "I bought it": the item form, filled from the wish. */
function BoughtScreen({ wish, onCancel }: { wish: WishlistEntry; onCancel: () => void }) {
  const currency = usePreferences((s) => s.currency);
  const [draft, setDraft] = useState<ItemDraft>(() => boughtDraft(wish, currency, new Date()));
  const [saving, setSaving] = useState(false);
  const add = async (fields: DraftFields) => {
    if (saving) return;
    setSaving(true);
    try {
      await buyWish(wish, fields);
      toast(`${fields.name} is hanging in your wardrobe`);
      close();
    } catch (error) {
      console.warn('[wishlist]', error);
      haptics.warning();
      toast('Couldn’t add it. Try again.', 'info');
      setSaving(false);
    }
  };
  return (
    <DetailsScreen
      asModal
      title="I bought it"
      leading={{ icon: X, label: 'Back to the wish', onPress: onCancel }}
      draft={draft}
      onChange={setDraft}
      previewUri={wish.imageUri}
      submitLabel="Add to wardrobe"
      submitting={saving}
      onSubmit={(fields) => void add(fields)}
    />
  );
}

function Pairs({ wish, onEdit }: { wish: WishlistEntry; onEdit: () => void }) {
  const { items, loaded } = useLookItems();
  if (!loaded) return null;
  if (!wish.category || wish.colors.length === 0)
    return (
      <View className="items-start gap-3 rounded-md bg-surface-tinted p-4">
        <Text variant="bodySm" tone="muted">
          Add its category and colour to see what you own that goes with it.
        </Text>
        <Button label="Add them" size="sm" variant="secondary" onPress={onEdit} />
      </View>
    );
  const pairs = piecesThatPair({ category: wish.category, colors: wish.colors }, items);
  return (
    <View>
      <Text variant="title2" accessibilityRole="header">
        {pairs.length === 0
          ? 'Nothing you own pairs with it yet'
          : `Pairs with ${pairs.length} ${pairs.length === 1 ? 'piece' : 'pieces'} you own`}
      </Text>
      <Text variant="caption" className="mt-1">
        {pairs.length === 0
          ? 'Going by its colour and what you’d wear it with.'
          : `By colour and what you’d wear ${CATEGORY_LABEL[wish.category].toLowerCase()} with.`}
      </Text>
      {pairs.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -20, marginTop: 12 }}
          contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
        >
          {pairs.slice(0, 16).map((p) => (
            <View
              key={p.id}
              accessible
              accessibilityLabel={p.name}
              className="items-center justify-center rounded-[16px] bg-surface-tinted"
              style={{ width: 76, height: 88 }}
            >
              <Cutout uri={p.thumbUri} width={56} height={66} />
            </View>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function WishDetail({ wish, onEdit, onBought }: { wish: WishlistEntry; onEdit: () => void; onBought: () => void }) {
  const insets = useSafeAreaInsets();
  const modalTop = useModalInset();
  const { width } = useWindowDimensions();
  const art = Math.min(260, width * 0.62);
  const site = siteName(wish.url);
  const facts = [
    wish.price !== null ? formatMoney(wish.price, wish.currency) : null,
    wish.category ? CATEGORY_LABEL[wish.category] : null,
    wish.colors[0]?.name ?? null,
  ].filter(Boolean);
  const open = async () => {
    const url = cleanUrl(wish.url ?? '');
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      toast('Couldn’t open that link', 'info');
    }
  };
  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View
          className="items-center justify-center bg-surface-tinted"
          style={{ height: modalTop + art + 90, paddingTop: modalTop }}
        >
          {wish.imageUri ? (
            <Cutout
              uri={wishPicture(wish.imageUri)}
              width={art * 0.86}
              height={art}
              shadow="lifted"
              accessibilityLabel={wish.name}
            />
          ) : (
            <Text variant="bodySm" tone="muted">
              No picture yet
            </Text>
          )}
          <View className="absolute left-4 right-4 flex-row justify-between" style={{ top: modalTop + 16 }}>
            <IconButton icon={X} accessibilityLabel="Close" onPress={close} />
            <IconButton icon={Pencil} accessibilityLabel="Edit" onPress={onEdit} />
          </View>
        </View>
        <View className="gap-6 px-5 pt-5">
          <View>
            <Text variant="display2" accessibilityRole="header">
              {wish.name}
            </Text>
            {facts.length > 0 ? (
              <Text variant="bodySm" tone="muted" className="mt-1.5">
                {facts.join(' · ')}
              </Text>
            ) : null}
            {wish.notes ? (
              <Text variant="body" className="mt-3">
                {wish.notes}
              </Text>
            ) : null}
            {site ? (
              <Button
                label={`Open ${site}`}
                icon={ExternalLink}
                size="sm"
                variant="secondary"
                className="mt-4"
                onPress={() => void open()}
              />
            ) : null}
          </View>
          <Pairs wish={wish} onEdit={onEdit} />
        </View>
      </ScrollView>
      <View
        className="flex-row gap-2.5 border-t border-line bg-background px-5 pt-3.5"
        style={{ paddingBottom: insets.bottom + 14 }}
      >
        <IconButton
          icon={Trash2}
          size={52}
          accessibilityLabel="Remove from the wishlist"
          onPress={() => {
            removeWish(wish.id);
            haptics.statusChanged();
          }}
        />
        <Button label="I bought it" icon={ShoppingBag} variant="accent" className="flex-1" onPress={onBought} />
      </View>
    </View>
  );
}

/** One wish: what it is, what it goes with, and what to do about it. */
export function WishScreen({ id, byLink }: { id: string | null; byLink: boolean }) {
  const { wish, loaded } = useWish(id);
  const [mode, setMode] = useState<'view' | 'edit' | 'bought'>('view');

  if (!id) return <WishEditor wish={null} byLink={byLink} onDone={close} />;
  if (wish) {
    if (mode === 'edit') return <WishEditor wish={wish} byLink={false} onDone={() => setMode('view')} />;
    if (mode === 'bought') return <BoughtScreen wish={wish} onCancel={() => setMode('view')} />;
    return <WishDetail wish={wish} onEdit={() => setMode('edit')} onBought={() => setMode('bought')} />;
  }
  return (
    <View className="flex-1 gap-3 bg-background px-5 pt-6">
      {!loaded ? (
        <>
          <Skeleton height={300} radius={28} />
          <Skeleton height={36} width="60%" radius={10} />
        </>
      ) : mode === 'bought' ? null : (
        <>
          <IconButton icon={X} accessibilityLabel="Close" onPress={close} />
          <EmptyState
            title="Off your wishlist"
            body="Changed your mind? It can go straight back."
            actionLabel="Put it back"
            actionIcon={Heart}
            onAction={() => {
              putWishBack(id);
              haptics.statusChanged();
            }}
          />
        </>
      )}
    </View>
  );
}
