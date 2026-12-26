import { Minus, Plus, X } from 'lucide-react-native';
import type { RefObject } from 'react';
import { View } from 'react-native';

import { Button, Cutout, IconButton, Sheet, Text, type SheetRef } from '@/components/ui';
import { CATEGORY_LABEL } from '@/features/items/catalog';
import type { LookItem } from '@/features/suggestions/useLookItems';

import { QUANTITY_MAX, type PackLine } from './list';
import { removeLine, removeOutfitFromTrip, updateLine } from './mutations';

/** One line of the packing list: how many, and taking it off. */
export function LineSheet({
  ref,
  tripId,
  line,
  outfitNames,
}: {
  ref: RefObject<SheetRef | null>;
  tripId: string;
  line: PackLine<LookItem> | undefined;
  outfitNames: ReadonlyMap<string, string>;
}) {
  const step = (by: number) => line && updateLine(tripId, line, { quantity: line.quantity + by });
  const fromOutfit = !!line && line.outfitIds.length > 0;
  return (
    <Sheet ref={ref} eyebrow={line ? CATEGORY_LABEL[line.piece.category] : 'Packing list'} title={line?.piece.name}>
      {line ? (
        <View>
          <View className="flex-row items-center gap-4">
            <View className="h-[92px] w-[84px] items-center justify-center rounded-[18px] bg-surface-tinted">
              <Cutout uri={line.piece.thumbUri} width={62} height={72} />
            </View>
            <View
              className="flex-1 flex-row items-center justify-between"
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel="How many"
              accessibilityValue={{ text: String(line.quantity) }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
            >
              <Text variant="body" weight="medium">
                How many
              </Text>
              <View className="flex-row items-center gap-3">
                <IconButton
                  icon={Minus}
                  variant="tinted"
                  accessibilityLabel="One fewer"
                  disabled={line.quantity <= 1}
                  style={{ opacity: line.quantity <= 1 ? 0.35 : 1 }}
                  onPress={() => step(-1)}
                />
                <Text variant="display3" className="text-center" style={{ minWidth: 30 }}>
                  {line.quantity}
                </Text>
                <IconButton
                  icon={Plus}
                  variant="tinted"
                  accessibilityLabel="One more"
                  disabled={line.quantity >= QUANTITY_MAX}
                  style={{ opacity: line.quantity >= QUANTITY_MAX ? 0.35 : 1 }}
                  onPress={() => step(1)}
                />
              </View>
            </View>
          </View>
          {fromOutfit ? (
            <View className="mt-5 gap-2.5">
              <Text variant="bodySm" tone="muted">
                It comes with an outfit on the list. Take the outfit off and its pieces go too, except ones you added or
                ticked yourself.
              </Text>
              {line.outfitIds.map((id) => (
                <Button
                  key={id}
                  label={`Take off ${outfitNames.get(id) ?? 'the outfit'}`}
                  icon={X}
                  variant="secondary"
                  fullWidth
                  onPress={() => {
                    removeOutfitFromTrip(tripId, id);
                    ref.current?.dismiss();
                  }}
                />
              ))}
            </View>
          ) : (
            <Button
              label="Take it off the list"
              icon={X}
              variant="danger"
              fullWidth
              className="mt-5"
              onPress={() => {
                removeLine(line);
                ref.current?.dismiss();
              }}
            />
          )}
        </View>
      ) : (
        <View className="h-24" />
      )}
    </Sheet>
  );
}
