import { Check, Undo2 } from 'lucide-react-native';
import { useState, type RefObject } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Button, Segmented, Sheet, Text, type SheetRef } from '@/components/ui';
import { PieceTile, pieceTileWidth } from '@/features/items/components/PieceTile';
import { isStorageWardrobe } from '@/features/items/placement';
import type { PlacementReceipt } from '@/features/items/mutations';
import { storeItems, undoPlacement } from '@/features/items/statusService';
import { createWardrobe } from '@/features/wardrobe/mutations';
import { useWardrobes } from '@/features/wardrobe/useWardrobeSummary';
import { planWardrobe } from '@/features/wardrobe/wardrobes';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/ThemeProvider';

import { HALF_LABEL, HALF_SEASONS, otherHalf } from './rotation';
import { useRotation, type RotationPiece } from './useRotation';

type Direction = 'away' | 'back';

const pieces = (n: number) => `${n} ${n === 1 ? 'piece' : 'pieces'}`;

/** One of the two directions as a hub hint: "Summer → Storage". */
export function rotationHint({ half, away, back }: Pick<ReturnType<typeof useRotation>, 'half' | 'away' | 'back'>) {
  const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (away.move.length > 0) return `${title(HALF_LABEL[otherHalf(half)])} → Storage`;
  if (back.inSeason.length > 0) return `${title(HALF_LABEL[half])} → wardrobe`;
  return 'All in season';
}

function Tiles({
  items,
  isOn,
  onToggle,
}: {
  items: readonly RotationPiece[];
  isOn: (id: string) => boolean;
  onToggle: (id: string) => void;
}) {
  const { width } = useWindowDimensions();
  const tile = pieceTileWidth(width);
  return (
    <View className="flex-row flex-wrap gap-2">
      {items.map((p) => (
        <PieceTile key={p.id} piece={p} width={tile} selected={isOn(p.id)} onToggle={() => onToggle(p.id)} />
      ))}
    </View>
  );
}

/**
 * Me → Rotate season: everything tagged only for the other half of the year
 * goes into Storage in one move, or comes back out. Preview, confirm, undo.
 */
export function RotationSheet({ ref, now }: { ref: RefObject<SheetRef | null>; now: Date }) {
  const { colors } = useTheme();
  const { half, away, back } = useRotation(now);
  const wardrobes = useWardrobes();
  const hasStorage = wardrobes.some(isStorageWardrobe);
  const [chosen, setChosen] = useState<Direction | null>(null);
  /** Pieces switched from their default: on for everything offered, off for "also in Storage". */
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const [done, setDone] = useState<{ direction: Direction; receipt: PlacementReceipt } | null>(null);

  const direction: Direction = chosen ?? (away.move.length === 0 && back.inSeason.length > 0 ? 'back' : 'away');
  const offered = direction === 'away' ? away.move : back.inSeason;
  const extra = direction === 'away' ? [] : back.rest;
  const picked = [...offered.filter((p) => !flipped.has(p.id)), ...extra.filter((p) => flipped.has(p.id))].map(
    (p) => p.id,
  );
  const isOn = (id: string) => picked.includes(id);

  const toggle = (id: string) =>
    setFlipped((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const reset = () => {
    setChosen(null);
    setFlipped(new Set());
    setDone(null);
  };
  const close = () => ref.current?.dismiss();

  const move = () => {
    const { receipt } = storeItems(picked, direction);
    if (receipt.length === 0) {
      toast('Nothing could be moved', 'info');
      return;
    }
    setDone({ direction, receipt });
  };
  const undo = () => {
    if (!done) return;
    undoPlacement(done.receipt);
    toast(`Put back ${pieces(done.receipt.length)}`);
    setDone(null);
    setFlipped(new Set());
  };
  const makeStorage = () => {
    const plan =
      planWardrobe('Storage', 'storage', wardrobes) ?? planWardrobe('Seasonal storage', 'storage', wardrobes);
    if (plan) createWardrobe(plan);
  };

  const season = HALF_LABEL[direction === 'away' ? otherHalf(half) : half];
  const [first, second] = HALF_SEASONS[direction === 'away' ? otherHalf(half) : half];

  if (done) {
    const n = done.receipt.length;
    return (
      <Sheet ref={ref} onDismiss={reset}>
        <View className="items-center pt-3" accessibilityLiveRegion="polite">
          <View className="h-16 w-16 items-center justify-center rounded-pill bg-success-soft">
            <Check size={28} color={colors.success} strokeWidth={2.4} />
          </View>
          <Text variant="display3" className="mt-4 text-center">
            {done.direction === 'away' ? `${pieces(n)} packed away` : `${pieces(n)} back in your wardrobe`}
          </Text>
          <Text variant="bodySm" tone="muted" className="mt-1.5 text-center">
            {done.direction === 'away'
              ? 'They’re in Storage. Come back here when the season turns.'
              : 'They’re hanging in their usual spots again.'}
          </Text>
        </View>
        <View className="mt-6 flex-row gap-2.5">
          <Button label="Undo" icon={Undo2} variant="secondary" className="flex-1" onPress={undo} />
          <Button label="Done" className="flex-1" onPress={close} />
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet
      ref={ref}
      eyebrow="Seasonal rotation"
      title={direction === 'away' ? `Pack ${season} away?` : `Bring ${season} back?`}
      scrollable
      onDismiss={reset}
    >
      <Segmented<Direction>
        accessibilityLabel="Direction"
        value={direction}
        onChange={(d) => {
          setChosen(d);
          setFlipped(new Set());
        }}
        options={[
          { value: 'away', label: 'Pack away', count: away.move.length },
          { value: 'back', label: 'Bring back', count: back.inSeason.length },
        ]}
      />
      <Text variant="bodySm" tone="muted" className="mt-4">
        {direction === 'away'
          ? `Everything tagged only for ${first} or ${second} moves to Storage in one go. Tap a piece to leave it out.`
          : `Stored pieces tagged for ${first} or ${second} go back to their usual spots. Tap a piece to leave it.`}
      </Text>
      <View className="mt-4">
        {offered.length > 0 ? (
          <Tiles items={offered} isOn={isOn} onToggle={toggle} />
        ) : (
          <View className="rounded-md bg-surface-tinted p-4">
            <Text variant="bodySm" tone="muted">
              {direction === 'away'
                ? `Nothing to pack away: no piece in your wardrobe is tagged only for ${first} or ${second}.`
                : `Nothing in Storage is tagged for ${first} or ${second}.`}
            </Text>
          </View>
        )}
      </View>
      {direction === 'away' && away.out.length > 0 ? (
        <Text variant="caption" className="mt-3">
          {away.out.length === 1 ? `${away.out[0]!.name} is` : `${pieces(away.out.length)} are`} out right now (worn,
          lent or in the wash) and won’t be moved.
        </Text>
      ) : null}
      {extra.length > 0 ? (
        <View className="mt-5 gap-2.5">
          <Text variant="eyebrow">Also in Storage</Text>
          <Tiles items={extra} isOn={isOn} onToggle={toggle} />
        </View>
      ) : null}
      {direction === 'away' && !hasStorage ? (
        <Button label="Create a Storage wardrobe first" fullWidth className="mt-6" onPress={makeStorage} />
      ) : (
        <Button
          label={
            direction === 'away' ? `Move ${pieces(picked.length)} to Storage` : `Bring ${pieces(picked.length)} back`
          }
          fullWidth
          disabled={picked.length === 0}
          haptic="none"
          className="mt-6"
          onPress={move}
        />
      )}
    </Sheet>
  );
}
