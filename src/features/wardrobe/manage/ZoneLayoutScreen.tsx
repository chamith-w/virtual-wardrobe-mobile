import { router } from 'expo-router';
import { Footprints, Layers, Plus, Rows3, ShoppingBag, Trash2, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HangerIcon } from '@/components/illustrations/Glyphs';
import {
  AnimatedPressable,
  Button,
  Chip,
  Field,
  IconButton,
  ReorderList,
  Sheet,
  Skeleton,
  Text,
  type SheetRef,
  useModalInset,
} from '@/components/ui';
import type { Zone } from '@/db/schema';
import { ZONE_TYPES, type ZoneType } from '@/features/items/catalog';
import { haptics } from '@/lib/haptics';
import { toast } from '@/store/toast';
import { useTheme, withAlpha } from '@/theme/ThemeProvider';

import { addZone, deleteZone, renameZone, reorderZones } from '../mutations';
import { useActiveWardrobe, useZones } from '../useWardrobeData';
import { useZoneSummary } from '../useWardrobeSummary';
import { defaultZoneName, ZONE_NAME_MAX, ZONE_TYPE_HINT, ZONE_TYPE_LABEL, zoneNameProblem } from '../zones';

const pieces = (n: number) => `${n} ${n === 1 ? 'piece' : 'pieces'}`;

function ZoneIcon({ type, size = 21, color }: { type: ZoneType; size?: number; color: string }) {
  const props = { size, color, strokeWidth: 1.8 };
  if (type === 'rail') return <HangerIcon size={size} color={color} />;
  if (type === 'shelf') return <Layers {...props} />;
  if (type === 'drawer') return <Rows3 {...props} />;
  if (type === 'shoes') return <Footprints {...props} />;
  return <ShoppingBag {...props} />;
}

function EditZone({
  zone,
  siblings,
  count,
  onDone,
}: {
  zone: Zone;
  siblings: readonly Zone[];
  count: number;
  onDone: () => void;
}) {
  const [name, setName] = useState(zone.name);
  const [touched, setTouched] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const problem = zoneNameProblem(name, zone.id, siblings);
  const last = siblings.length <= 1;

  const save = () => {
    setTouched(true);
    if (problem) {
      haptics.warning();
      return;
    }
    renameZone(zone.id, name);
    haptics.statusChanged();
    onDone();
  };
  const remove = () => {
    const moved = deleteZone(zone);
    if (moved === null) return;
    haptics.statusChanged();
    toast(moved > 0 ? `${zone.name} removed · ${pieces(moved)} moved` : `${zone.name} removed`);
    onDone();
  };

  return (
    <View>
      <Field
        inSheet
        label="Name"
        className=""
        value={name}
        onChangeText={setName}
        onSubmitEditing={save}
        returnKeyType="done"
        autoCapitalize="sentences"
        maxLength={ZONE_NAME_MAX}
        error={touched ? problem : null}
      />
      <Button label="Save" fullWidth className="mt-6" onPress={save} />
      <View className="mt-5 border-t border-line pt-4">
        {last ? (
          <Text variant="caption" className="text-center">
            A wardrobe needs at least one zone, so this one stays.
          </Text>
        ) : confirming ? (
          <View className="gap-3 rounded-md bg-danger-soft p-3.5">
            <Text variant="bodySm" weight="semibold">
              {count > 0
                ? `${count === 1 ? 'Its one piece moves' : `Its ${pieces(count)} move`} to the next best zone in this wardrobe.`
                : 'It’s empty, so nothing needs moving.'}
            </Text>
            <View className="flex-row gap-2.5">
              <Button label="Keep it" variant="secondary" size="sm" onPress={() => setConfirming(false)} />
              <Button label="Remove zone" variant="danger" size="sm" className="flex-1" onPress={remove} />
            </View>
          </View>
        ) : (
          <Button
            label="Remove zone"
            variant="ghost"
            icon={Trash2}
            className="self-center"
            onPress={() => setConfirming(true)}
          />
        )}
      </View>
    </View>
  );
}

function NewZone({
  wardrobeId,
  siblings,
  onDone,
}: {
  wardrobeId: string;
  siblings: readonly Zone[];
  onDone: () => void;
}) {
  const [type, setType] = useState<ZoneType>('shelf');
  /** Null until it's typed in: the suggested name follows the type. */
  const [typed, setTyped] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const name = typed ?? defaultZoneName(type, siblings);
  const problem = zoneNameProblem(name, null, siblings);
  const add = () => {
    setTouched(true);
    if (problem || !addZone(wardrobeId, type, name)) {
      haptics.warning();
      return;
    }
    haptics.statusChanged();
    toast(`${name.trim()} added`);
    onDone();
  };
  return (
    <View>
      <Text variant="eyebrow" className="mb-2.5">
        Kind
      </Text>
      <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
        {ZONE_TYPES.map((t) => (
          <Chip
            key={t}
            label={ZONE_TYPE_LABEL[t]}
            accessibilityRole="radio"
            selected={t === type}
            onPress={() => setType(t)}
          />
        ))}
      </View>
      <Text variant="caption" className="mb-5 mt-2">
        {ZONE_TYPE_HINT[type]}
      </Text>
      <Field
        inSheet
        label="Name"
        className=""
        value={name}
        onChangeText={setTyped}
        onSubmitEditing={add}
        returnKeyType="done"
        autoCapitalize="sentences"
        maxLength={ZONE_NAME_MAX}
        error={touched ? problem : null}
      />
      <Button label="Add zone" fullWidth className="mt-6" onPress={add} />
    </View>
  );
}

/** Me → Settings → Zone layout: the rails, shelves and drawers of each wardrobe, top to bottom. */
export function ZoneLayoutScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const modalTop = useModalInset();
  const { wardrobes, active } = useActiveWardrobe();
  const { data: allZones, loaded } = useZones();
  const [chosen, setChosen] = useState<string | null>(null);
  const wardrobe = wardrobes.find((w) => w.id === chosen) ?? active;
  const zones = allZones.filter((z) => z.wardrobeId === wardrobe?.id);
  const summary = useZoneSummary(wardrobe?.id);
  const countOf = (id: string) => summary.find((z) => z.id === id)?.n ?? 0;
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = zones.find((z) => z.id === editingId);
  const [dragging, setDragging] = useState(false);
  const editSheet = useRef<SheetRef>(null);
  const newSheet = useRef<SheetRef>(null);

  return (
    <View className="flex-1 bg-background">
      <GHScrollView
        scrollEnabled={!dragging}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: modalTop + 20, paddingBottom: insets.bottom + 32 }}
      >
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1">
            <Text variant="eyebrow">Settings</Text>
            <Text variant="display2" className="mt-1.5" accessibilityRole="header">
              Zone layout
            </Text>
          </View>
          <IconButton icon={X} accessibilityLabel="Close" onPress={() => router.back()} />
        </View>
        <Text variant="bodySm" tone="muted" className="mt-2">
          Your closet shows these from top to bottom. Drag the handle to reorder, tap one to rename or remove it.
        </Text>
        {wardrobes.length > 1 ? (
          <View className="mt-4 flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel="Wardrobe">
            {wardrobes.map((w) => (
              <Chip
                key={w.id}
                label={w.name}
                accessibilityRole="radio"
                selected={w.id === wardrobe?.id}
                onPress={() => setChosen(w.id)}
              />
            ))}
          </View>
        ) : null}

        <View className="mt-5">
          {!loaded ? (
            <View className="gap-2" accessibilityLabel="Loading">
              <Skeleton height={68} radius={20} />
              <Skeleton height={68} radius={20} />
              <Skeleton height={68} radius={20} />
            </View>
          ) : (
            <ReorderList
              key={wardrobe?.id}
              rows={zones.map((z) => ({
                id: z.id,
                title: z.name,
                caption: `${ZONE_TYPE_LABEL[z.type]} · ${pieces(countOf(z.id))}`,
                icon: <ZoneIcon type={z.type} color={colors.ink} />,
              }))}
              hint="Rename or remove it"
              onReorder={reorderZones}
              onDraggingChange={setDragging}
              onPress={(id) => {
                setEditingId(id);
                editSheet.current?.present();
              }}
            />
          )}
        </View>

        <AnimatedPressable
          accessibilityLabel="Add a zone"
          onPress={() => newSheet.current?.present()}
          scaleTo={0.98}
          className="h-[68px] flex-row items-center gap-3.5 rounded-md border-[1.5px] border-dashed border-line-strong px-3"
          style={{ backgroundColor: withAlpha(colors.surface, 0.4) }}
        >
          <View className="h-[46px] w-[46px] items-center justify-center rounded-[16px] bg-surface-tinted">
            <Plus size={20} color={colors.ink} strokeWidth={1.9} />
          </View>
          <Text variant="body" weight="semibold">
            Add a zone
          </Text>
        </AnimatedPressable>
      </GHScrollView>

      <Sheet
        ref={editSheet}
        eyebrow={editing ? ZONE_TYPE_LABEL[editing.type] : 'Zone'}
        title={editing?.name ?? 'Zone'}
        onDismiss={() => setEditingId(null)}
      >
        {editing ? (
          <EditZone
            key={editing.id}
            zone={editing}
            siblings={zones}
            count={countOf(editing.id)}
            onDone={() => editSheet.current?.dismiss()}
          />
        ) : (
          <View className="h-24" />
        )}
      </Sheet>
      <Sheet ref={newSheet} eyebrow={wardrobe?.name} title="Add a zone">
        {wardrobe ? (
          <NewZone wardrobeId={wardrobe.id} siblings={zones} onDone={() => newSheet.current?.dismiss()} />
        ) : (
          <View className="h-24" />
        )}
      </Sheet>
    </View>
  );
}
