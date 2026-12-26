import { View } from 'react-native';

import { AnimatedPressable, CheckBadge, Cutout } from '@/components/ui';

/** A garment to tick on or off, for picking several at once. */
export function PieceTile({
  piece,
  width,
  selected,
  onToggle,
}: {
  piece: { name: string; thumbUri: string | null };
  width: number;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <AnimatedPressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={piece.name}
      onPress={onToggle}
      scaleTo={0.94}
      className={[
        'items-center justify-center rounded-[16px] bg-surface-tinted',
        selected ? 'border-2 border-ink' : '',
      ].join(' ')}
      style={{ width, height: width * 1.15 }}
    >
      <Cutout uri={piece.thumbUri} width={width * 0.72} height={width * 0.86} />
      {selected ? (
        <View className="absolute right-1 top-1">
          <CheckBadge />
        </View>
      ) : null}
    </AnimatedPressable>
  );
}

/** Tile width for `columns` across a sheet, with 8pt gaps. */
export const pieceTileWidth = (screenWidth: number, columns = 4) =>
  Math.floor((screenWidth - 40 - (columns - 1) * 8) / columns);
