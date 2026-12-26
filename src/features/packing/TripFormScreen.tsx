import { router } from 'expo-router';
import { CalendarDays, MapPin, Trash2, X } from 'lucide-react-native';
import { useRef, useState, type RefObject } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AnimatedPressable,
  Button,
  DatePickerSheet,
  EmptyState,
  Field,
  IconButton,
  Skeleton,
  Text,
  type SheetRef,
  useModalInset,
} from '@/components/ui';
import type { Trip } from '@/db/schema';
import type { CityResult } from '@/features/weather/types';
import { useCitySearch } from '@/features/weather/useCitySearch';
import { addDays, formatWeekdayDay, fromDayKey, startOfDay, toDayKey } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/ThemeProvider';

import { nightsLabel, nightsOf, TRIP_NAME_MAX, tripName, tripProblem, type TripDraft } from './list';
import { deleteTrip, saveTrip } from './mutations';
import { useTrip } from './usePacking';

const START_PRESETS = [
  { label: 'Tomorrow', days: 1 },
  { label: 'In a week', days: 7 },
  { label: 'In 2 weeks', days: 14 },
  { label: 'In a month', days: 30 },
];

function blankTrip(now: Date): TripDraft {
  return {
    name: '',
    destination: '',
    latitude: null,
    longitude: null,
    startDate: toDayKey(addDays(now, 7)),
    endDate: toDayKey(addDays(now, 10)),
  };
}

function draftOf(trip: Trip): TripDraft {
  const { name, destination, latitude, longitude, startDate, endDate } = trip;
  // A name that only repeats the city is left blank, so it follows a new destination.
  return {
    name: name === tripName({ name: '', destination }) ? '' : name,
    destination,
    latitude,
    longitude,
    startDate,
    endDate,
  };
}

function DateBox({ label, day, onPress }: { label: string; day: string; onPress: () => void }) {
  const { colors } = useTheme();
  const text = formatWeekdayDay(fromDayKey(day));
  return (
    <AnimatedPressable
      accessibilityLabel={`${label}, ${text}`}
      accessibilityHint="Opens a calendar"
      onPress={onPress}
      scaleTo={0.97}
      className="flex-1 flex-row items-center gap-3 rounded-[14px] bg-surface-tinted px-3.5 py-3"
    >
      <CalendarDays size={19} color={colors.ink} strokeWidth={1.8} />
      <View className="min-w-0 flex-1">
        <Text variant="caption">{label}</Text>
        <Text variant="bodySm" weight="semibold" numberOfLines={1}>
          {text}
        </Text>
      </View>
    </AnimatedPressable>
  );
}

function Destination({
  draft,
  onChange,
  error,
}: {
  draft: TripDraft;
  onChange: (change: Partial<TripDraft>) => void;
  error: string | null;
}) {
  const { colors } = useTheme();
  const placed = draft.latitude !== null;
  // Once a city is chosen its name isn't searched for again.
  const { name, active, searching, results, failed } = useCitySearch(placed ? '' : draft.destination);
  const choose = (city: CityResult) => {
    haptics.tap();
    const country = city.region.split(',').pop()?.trim();
    onChange({
      destination: country ? `${city.name}, ${country}` : city.name,
      latitude: city.latitude,
      longitude: city.longitude,
    });
  };
  return (
    <View>
      <Field
        label="Where to"
        className=""
        value={draft.destination}
        onChangeText={(destination) => onChange({ destination, latitude: null, longitude: null })}
        placeholder="Lisbon"
        autoCapitalize="words"
        autoCorrect={false}
        error={error}
        trailing={
          placed ? (
            <View className="pr-3.5" accessible accessibilityLabel="Found on the map">
              <MapPin size={18} color={colors.accentSecondary} strokeWidth={2} />
            </View>
          ) : undefined
        }
      />
      {active ? (
        <View className="mt-2" accessibilityLiveRegion="polite">
          {searching && results.length === 0 ? (
            <View className="gap-3 py-2">
              <Skeleton height={18} width="60%" radius={6} />
              <Skeleton height={18} width="45%" radius={6} />
            </View>
          ) : null}
          {results.slice(0, 5).map((city) => (
            <AnimatedPressable
              key={city.id}
              accessibilityLabel={[city.name, city.region].filter(Boolean).join(', ')}
              onPress={() => choose(city)}
              scaleTo={0.98}
              className="min-h-[52px] flex-row items-center gap-3 border-b border-line py-1.5"
            >
              <MapPin size={17} color={colors.muted} strokeWidth={1.9} />
              <View className="min-w-0 flex-1">
                <Text variant="bodySm" weight="semibold" numberOfLines={1}>
                  {city.name}
                </Text>
                {city.region ? (
                  <Text variant="caption" numberOfLines={1}>
                    {city.region}
                  </Text>
                ) : null}
              </View>
            </AnimatedPressable>
          ))}
          {failed ? (
            <Text variant="caption" className="pt-1">
              Couldn’t reach the city search. You can save the trip as it is and pick the city later for its forecast.
            </Text>
          ) : !searching && results.length === 0 ? (
            <Text variant="caption" className="pt-1">
              No city called “{name}”. You can still save it, without a forecast.
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function TripForm({ trip, initial, now }: { trip: Trip | null; initial: TripDraft; now: Date }) {
  const insets = useSafeAreaInsets();
  const modalTop = useModalInset();
  const [draft, setDraft] = useState(initial);
  const [touched, setTouched] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const startSheet = useRef<SheetRef>(null);
  const endSheet = useRef<SheetRef>(null);
  const change = (part: Partial<TripDraft>) => setDraft((d) => ({ ...d, ...part }));
  const problem = tripProblem(draft);
  const nights = nightsOf(draft);
  const start = fromDayKey(draft.startDate);
  const suggested = tripName({ name: '', destination: draft.destination });

  const pick = (sheet: RefObject<SheetRef | null>, part: Partial<TripDraft>) => {
    sheet.current?.dismiss();
    haptics.tap();
    change(part);
  };
  const save = () => {
    setTouched(true);
    if (problem) {
      haptics.warning();
      return;
    }
    const id = saveTrip(trip?.id ?? null, draft);
    haptics.statusChanged();
    router.back();
    if (trip) toast('Trip saved');
    else router.push({ pathname: '/packing/[id]', params: { id } });
  };
  const remove = () => {
    if (!trip) return;
    deleteTrip(trip.id);
    haptics.statusChanged();
    toast(`${trip.name} deleted`, 'info');
    // Past the packing list of the trip that no longer exists.
    router.dismissTo('/packing');
  };

  return (
    <KeyboardAvoidingView className="flex-1 bg-background" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: modalTop + 20, paddingBottom: insets.bottom + 32 }}
      >
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1">
            <Text variant="eyebrow">Packing</Text>
            <Text variant="display2" className="mt-1.5" accessibilityRole="header">
              {trip ? 'Edit trip' : 'New trip'}
            </Text>
          </View>
          <IconButton icon={X} accessibilityLabel="Close without saving" onPress={() => router.back()} />
        </View>
        <View className="mt-6 gap-6">
          <Destination draft={draft} onChange={change} error={touched && !draft.destination.trim() ? problem : null} />
          <View>
            <Text variant="eyebrow" className="mb-2">
              When
            </Text>
            <View className="flex-row gap-2.5">
              <DateBox label="Leave" day={draft.startDate} onPress={() => startSheet.current?.present()} />
              <DateBox label="Back" day={draft.endDate} onPress={() => endSheet.current?.present()} />
            </View>
            <Text variant="caption" className="mt-2">
              {nightsLabel(nights)}
            </Text>
          </View>
          <Field
            label="Name (optional)"
            className=""
            value={draft.name}
            onChangeText={(name) => change({ name })}
            placeholder={suggested || 'Autumn weekend'}
            maxLength={TRIP_NAME_MAX}
            returnKeyType="done"
          />
        </View>
        <Button label={trip ? 'Save' : 'Create packing list'} fullWidth className="mt-8" onPress={save} />
        {trip ? (
          <View className="mt-5 border-t border-line pt-4">
            {confirming ? (
              <View className="gap-3 rounded-md bg-danger-soft p-3.5">
                <Text variant="bodySm" weight="semibold">
                  Delete this trip and its packing list? Your pieces and outfits stay.
                </Text>
                <View className="flex-row gap-2.5">
                  <Button label="Keep it" variant="secondary" size="sm" onPress={() => setConfirming(false)} />
                  <Button label="Delete trip" variant="danger" size="sm" className="flex-1" onPress={remove} />
                </View>
              </View>
            ) : (
              <Button
                label="Delete trip"
                variant="ghost"
                icon={Trash2}
                className="self-center"
                onPress={() => setConfirming(true)}
              />
            )}
          </View>
        ) : null}
      </ScrollView>
      <DatePickerSheet
        ref={startSheet}
        eyebrow="Trip"
        title="When do you leave?"
        initial={start}
        // A trip that has already begun can keep its first day.
        min={start < startOfDay(now) ? start : startOfDay(now)}
        presets={START_PRESETS}
        confirmLabel={(day) => `Leave ${formatWeekdayDay(day)}`}
        onPick={(day) =>
          // The trip keeps its length when it moves.
          pick(startSheet, { startDate: toDayKey(day), endDate: toDayKey(addDays(day, nights)) })
        }
      />
      <DatePickerSheet
        ref={endSheet}
        eyebrow="Trip"
        title="When are you back?"
        initial={fromDayKey(draft.endDate)}
        min={start}
        presets={[]}
        confirmLabel={(day) => `Back ${formatWeekdayDay(day)}`}
        onPick={(day) => pick(endSheet, { endDate: toDayKey(day) })}
      />
    </KeyboardAvoidingView>
  );
}

/** Create or edit a trip: where, when, and what to call it. */
export function TripFormScreen({ id }: { id: string | null }) {
  const [now] = useState(() => new Date());
  const { trip, loaded } = useTrip(id ?? '');
  if (!id) return <TripForm trip={null} initial={blankTrip(now)} now={now} />;
  if (trip) return <TripForm key={trip.id} trip={trip} initial={draftOf(trip)} now={now} />;
  return (
    <View className="flex-1 bg-background px-5 pt-20">
      {loaded ? (
        <EmptyState
          title="This trip is gone"
          body="It may have been deleted."
          actionLabel="Close"
          onAction={() => router.back()}
        />
      ) : (
        <Skeleton height={136} radius={22} />
      )}
    </View>
  );
}
