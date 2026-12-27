import { Camera, ChevronRight, Link2, type LucideIcon } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AnimatedPressable,
  Button,
  Chip,
  Cutout,
  Field,
  IconButton,
  Skeleton,
  Swatch,
  Text,
  type SheetRef,
  useModalInset,
} from '@/components/ui';
import type { ItemColor } from '@/db/schema';
import { CategoryPickSheet } from '@/features/add/review/CategoryPickSheet';
import { CATEGORY_LABEL } from '@/features/items/catalog';
import { MAX_COLORS, NAME_MAX, toggleColor } from '@/features/items/details/draft';
import { CURRENCIES } from '@/features/items/details/options';
import { FASHION_PALETTE } from '@/lib/color';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';

import { editWish, NOTES_MAX, validateWish, wishFields, type WishDraft, type WishFields } from './draft';

export type LinkReader = {
  state: 'idle' | 'reading' | 'read' | 'failed' | 'not_a_link';
  onRead: () => void;
};

/**
 * The wish form as a full screen, used for a photo, a link, a plain note and
 * edits. With `linkReader` it leads with the address and can fill itself in
 * from the shop's page.
 */
export function WishForm({
  title,
  leading,
  draft,
  onChange,
  pictureUri,
  pictureBusy = false,
  detected = [],
  linkReader,
  onAddPhoto,
  submitLabel,
  submitting,
  onSubmit,
}: {
  title: string;
  leading: { icon: LucideIcon; label: string; onPress: () => void };
  draft: WishDraft;
  onChange: (draft: WishDraft) => void;
  pictureUri: string | null;
  /** The picture is being fetched or cut out. */
  pictureBusy?: boolean;
  /** Colours found in the picture, offered first. */
  detected?: ItemColor[];
  linkReader?: LinkReader;
  /** Offered when there's no picture yet. */
  onAddPhoto?: () => void;
  submitLabel: string;
  submitting: boolean;
  onSubmit: (fields: WishFields) => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const modalTop = useModalInset();
  const scroll = useRef<ScrollViewInstance>(null);
  const categorySheet = useRef<SheetRef>(null);
  const [tried, setTried] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const errors = tried ? validateWish(draft) : {};
  const set = (change: Partial<WishDraft>) => onChange(editWish(draft, change));

  const found = new Set(detected.map((c) => c.name));
  const palette = [
    ...FASHION_PALETTE.filter((c) => found.has(c.name)),
    ...FASHION_PALETTE.filter((c) => !found.has(c.name)),
  ];
  const currencies: string[] = [...CURRENCIES];
  if (!currencies.includes(draft.currency)) currencies.unshift(draft.currency);

  const submit = () => {
    const fields = wishFields(draft);
    if (!fields) {
      setTried(true);
      haptics.warning();
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    onSubmit(fields);
  };

  const address = (
    <Field
      label="Link"
      className=""
      value={draft.url}
      onChangeText={(url) => set({ url })}
      placeholder="https://"
      keyboardType="url"
      autoCapitalize="none"
      autoCorrect={false}
      textContentType="URL"
      error={errors.url}
    />
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'android' ? 'height' : undefined}
    >
      <View className="h-11 flex-row items-center justify-between px-4" style={{ marginTop: modalTop + 16 }}>
        <IconButton icon={leading.icon} accessibilityLabel={leading.label} onPress={leading.onPress} />
        <Text variant="title2" accessibilityRole="header">
          {title}
        </Text>
        <View className="w-11" />
      </View>
      <ScrollView
        ref={scroll}
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32, gap: 24 }}
      >
        {linkReader ? (
          <View>
            {address}
            <Button
              label={linkReader.state === 'reading' ? 'Reading the page…' : 'Fill in from the page'}
              icon={Link2}
              size="sm"
              variant="secondary"
              className="mt-2.5"
              disabled={linkReader.state === 'reading' || !draft.url.trim()}
              onPress={linkReader.onRead}
            />
            <Text
              variant="caption"
              tone={linkReader.state === 'failed' || linkReader.state === 'not_a_link' ? 'danger' : 'muted'}
              className="mt-2"
              accessibilityLiveRegion="polite"
            >
              {linkReader.state === 'failed'
                ? 'That page couldn’t be read. Some shops block it; fill in the rest by hand.'
                : linkReader.state === 'not_a_link'
                  ? 'That doesn’t look like a web address. Paste the page’s link, like shop.com/loafers.'
                  : linkReader.state === 'read'
                    ? 'Filled in what the page had. Check it before saving.'
                    : 'Opens the shop’s page once from this phone to read its name, picture and price.'}
            </Text>
          </View>
        ) : null}

        <View className="flex-row items-center gap-4">
          <View className="h-[136px] w-[112px] items-center justify-center overflow-hidden rounded-[22px] bg-surface-tinted">
            {pictureBusy ? (
              <Skeleton width={112} height={136} radius={22} />
            ) : pictureUri ? (
              <Cutout uri={pictureUri} width={88} height={112} />
            ) : onAddPhoto ? (
              <AnimatedPressable
                accessibilityLabel="Add a photo"
                onPress={onAddPhoto}
                className="h-full w-full items-center justify-center gap-1.5"
              >
                <Camera size={22} color={colors.muted} strokeWidth={1.8} />
                <Text variant="caption" weight="semibold">
                  Add a photo
                </Text>
              </AnimatedPressable>
            ) : (
              <Camera size={22} color={colors.faint} strokeWidth={1.6} />
            )}
          </View>
          <Field
            label="Name"
            value={draft.name}
            onChangeText={(name) => set({ name })}
            placeholder="Suede loafers"
            maxLength={NAME_MAX}
            autoCapitalize="sentences"
            error={errors.name}
          />
        </View>

        <View>
          <Text variant="eyebrow" className="mb-2">
            Category
          </Text>
          <AnimatedPressable
            accessibilityLabel={`Category, ${draft.category ? CATEGORY_LABEL[draft.category] : 'not chosen'}`}
            onPress={() => categorySheet.current?.present()}
            scaleTo={0.98}
            className="h-12 flex-row items-center justify-between rounded-[14px] bg-surface-tinted px-3.5"
          >
            <Text variant="bodySm" weight="medium" tone={draft.category ? 'ink' : 'muted'}>
              {draft.category ? CATEGORY_LABEL[draft.category] : 'Pick one to see what it goes with'}
            </Text>
            <ChevronRight size={17} color={colors.muted} />
          </AnimatedPressable>
        </View>

        <View>
          <View className="mb-2 flex-row items-baseline justify-between">
            <Text variant="eyebrow">Colour</Text>
            <Text variant="caption">Up to {MAX_COLORS}, main one first</Text>
          </View>
          <View className="flex-row flex-wrap gap-x-1 gap-y-2">
            {palette.map((c) => (
              <Swatch
                key={c.name}
                hex={c.hex}
                name={c.name}
                size={34}
                selected={draft.colors.some((x) => x.name === c.name)}
                onPress={() => set({ colors: toggleColor(draft.colors, { hex: c.hex, name: c.name }) })}
              />
            ))}
          </View>
        </View>

        <View>
          <Field
            label="Price"
            className=""
            value={draft.price}
            onChangeText={(price) => set({ price })}
            placeholder="0.00"
            keyboardType="decimal-pad"
            error={errors.price}
            trailing={
              <AnimatedPressable
                accessibilityLabel={`Currency, ${draft.currency}`}
                accessibilityHint="Changes the currency"
                onPress={() => setCurrencyOpen((o) => !o)}
                className="mr-1.5 h-9 justify-center rounded-pill bg-surface px-2.5"
              >
                <Text variant="caption" weight="bold" tone="ink">
                  {draft.currency}
                </Text>
              </AnimatedPressable>
            }
          />
          {currencyOpen ? (
            <View className="mt-2 flex-row flex-wrap gap-2">
              {currencies.map((c) => (
                <Chip
                  key={c}
                  label={c}
                  selected={draft.currency === c}
                  onPress={() => {
                    set({ currency: c });
                    setCurrencyOpen(false);
                  }}
                />
              ))}
            </View>
          ) : null}
        </View>

        {linkReader ? null : address}

        <Field
          label="Notes"
          className=""
          value={draft.notes}
          onChangeText={(notes) => set({ notes })}
          placeholder="Wait for the sale, try a 39…"
          multiline
          maxLength={NOTES_MAX}
          style={{ minHeight: 88, paddingTop: 13, textAlignVertical: 'top' }}
        />
      </ScrollView>
      <View className="border-t border-line bg-background px-5 pt-3.5" style={{ paddingBottom: insets.bottom + 14 }}>
        <Button
          label={submitting ? 'Saving…' : submitLabel}
          variant="accent"
          fullWidth
          disabled={submitting || pictureBusy}
          onPress={submit}
        />
      </View>
      <CategoryPickSheet
        ref={categorySheet}
        suggested={draft.category}
        onPick={(category) => {
          categorySheet.current?.dismiss();
          set({ category });
        }}
      />
    </KeyboardAvoidingView>
  );
}
