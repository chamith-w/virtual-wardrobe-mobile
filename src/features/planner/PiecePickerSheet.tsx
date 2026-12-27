import { useState, type RefObject } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Button, SearchField, Sheet, Text, type SheetRef } from '@/components/ui';
import { CATEGORY_LABEL } from '@/features/items/catalog';
import { PieceTile, pieceTileWidth } from '@/features/items/components/PieceTile';
import type { LookItem } from '@/features/suggestions/useLookItems';

/** At most this many tiles; search narrows the rest (as "Lend something" does). */
const SHOWN = 48;

function PickerBody({
  candidates,
  prompt,
  onAdd,
}: {
  candidates: readonly LookItem[];
  prompt: string;
  onAdd: (ids: string[]) => void;
}) {
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = candidates
    .filter((p) => {
      const hay = [p.name, CATEGORY_LABEL[p.category], ...p.colors.map((c) => c.name)].join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .slice(0, SHOWN);
  const tile = pieceTileWidth(width);
  const n = picked.size;

  return (
    <View>
      <SearchField
        inSheet
        value={query}
        onChangeText={setQuery}
        placeholder={`Search ${candidates.length} pieces`}
        accessibilityLabel="Search pieces"
      />
      <View className="mt-3 flex-row flex-wrap gap-2">
        {matches.map((p) => {
          const on = picked.has(p.id);
          return (
            <PieceTile
              key={p.id}
              piece={p}
              width={tile}
              selected={on}
              onToggle={() =>
                setPicked((prev) => {
                  const next = new Set(prev);
                  if (on) next.delete(p.id);
                  else next.add(p.id);
                  return next;
                })
              }
            />
          );
        })}
      </View>
      {matches.length === 0 ? (
        <Text variant="bodySm" tone="muted" className="mt-2">
          Nothing matches “{query.trim()}”.
        </Text>
      ) : null}
      <Button
        label={n === 0 ? prompt : `Add ${n} ${n === 1 ? 'piece' : 'pieces'}`}
        fullWidth
        disabled={n === 0}
        className="mt-5"
        onPress={() => onAdd([...picked])}
      />
    </View>
  );
}

/** Tick any number of pieces: what else you wore (on top of the log sheet), or what to pack. */
export function PiecePickerSheet({
  ref,
  eyebrow = 'Log',
  title = 'Add what you wore',
  prompt = 'Pick what you wore',
  candidates,
  onAdd,
}: {
  ref: RefObject<SheetRef | null>;
  eyebrow?: string;
  title?: string;
  /** The button before anything is ticked. */
  prompt?: string;
  candidates: readonly LookItem[];
  onAdd: (ids: string[]) => void;
}) {
  return (
    <Sheet ref={ref} eyebrow={eyebrow} title={title} snapPoints={['80%']} scrollable stackBehavior="push">
      <PickerBody candidates={candidates} prompt={prompt} onAdd={onAdd} />
    </Sheet>
  );
}
