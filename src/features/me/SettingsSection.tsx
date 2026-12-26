import { router } from 'expo-router';
import { Download, Upload } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, Segmented, Sheet, Text, Toggle, type SheetRef } from '@/components/ui';
import { clearAllData, createEmptyWardrobes, resetToDemoData } from '@/db/seed';
import { BackupSheet } from '@/features/backup/BackupSheet';
import { ImportSheet } from '@/features/backup/ImportSheet';
import { NotificationsSheet, notificationsSummary } from '@/features/notifications/NotificationsSheet';
import { overridesSummary } from '@/features/planner/autoLaundry';
import { AutoLaundrySheet } from '@/features/planner/AutoLaundrySheet';
import { useWardrobes, useZoneSummary } from '@/features/wardrobe/useWardrobeSummary';
import { zonesLine } from '@/features/wardrobe/zones';
import { WeatherPlaceSheet } from '@/features/weather/WeatherPlaceSheet';
import { haptics } from '@/lib/haptics';
import { usePreferences, type TemperatureUnit, type ThemePreference } from '@/store/preferences';
import { useSession } from '@/store/session';
import { useTheme } from '@/theme/ThemeProvider';

import { CurrencySheet, currencySymbol } from './CurrencySheet';
import { SettingLink, SettingRow } from './SettingRow';

function ResetSheet({ ref }: { ref: React.RefObject<SheetRef | null> }) {
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
      haptics.statusChanged();
    } finally {
      setBusy(false);
      ref.current?.dismiss();
    }
  };
  return (
    <Sheet ref={ref} eyebrow="Demo data" title="Reset your closet?" locked={busy}>
      <Text variant="bodySm" tone="muted">
        This deletes every piece, outfit, log and photo on this device.
      </Text>
      <View className="mt-5 gap-2.5">
        <Button label="Reload the demo wardrobe" fullWidth disabled={busy} onPress={() => run(resetToDemoData)} />
        <Button
          label="Start with an empty closet"
          variant="secondary"
          fullWidth
          disabled={busy}
          onPress={() =>
            run(async () => {
              await clearAllData();
              await createEmptyWardrobes();
            })
          }
        />
      </View>
    </Sheet>
  );
}

/** Me → Settings: how the app looks, counts, reminds and keeps your closet. */
export function SettingsSection({ now, pieceCount }: { now: Date; pieceCount: number }) {
  const { preference, setPreference } = useTheme();
  const reduceMotion = usePreferences((s) => s.reduceMotion);
  const setReduceMotion = usePreferences((s) => s.setReduceMotion);
  const unit = usePreferences((s) => s.temperatureUnit);
  const setUnit = usePreferences((s) => s.setTemperatureUnit);
  const weatherPlace = usePreferences((s) => s.weatherPlace);
  const currency = usePreferences((s) => s.currency);
  const autoLaundry = usePreferences((s) => s.autoLaundry);
  const planReminder = usePreferences((s) => s.planReminder);
  const lendReminders = usePreferences((s) => s.lendReminders);
  const wardrobes = useWardrobes();
  const activeId = useSession((s) => s.activeWardrobeId);
  const shown = wardrobes.find((w) => w.id === activeId) ?? wardrobes[0];
  const zones = useZoneSummary(shown?.id);

  const placeSheet = useRef<SheetRef>(null);
  const currencySheet = useRef<SheetRef>(null);
  const laundrySheet = useRef<SheetRef>(null);
  const notificationsSheet = useRef<SheetRef>(null);
  const backupSheet = useRef<SheetRef>(null);
  const importSheet = useRef<SheetRef>(null);
  const resetSheet = useRef<SheetRef>(null);

  return (
    <View>
      <SettingRow label="Theme">
        <View className="w-52">
          <Segmented<ThemePreference>
            size="sm"
            accessibilityLabel="Theme"
            value={preference}
            onChange={setPreference}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </View>
      </SettingRow>
      <SettingRow label="Temperature">
        <View className="w-32">
          <Segmented<TemperatureUnit>
            size="sm"
            accessibilityLabel="Temperature unit"
            value={unit}
            onChange={setUnit}
            options={[
              { value: 'celsius', label: '°C' },
              { value: 'fahrenheit', label: '°F' },
            ]}
          />
        </View>
      </SettingRow>
      <SettingRow label="Reduce motion" hint="Fades instead of springs and 3D">
        <Toggle value={reduceMotion} onValueChange={setReduceMotion} accessibilityLabel="Reduce motion" />
      </SettingRow>
      <SettingLink
        label="Weather"
        value={weatherPlace?.kind === 'city' ? weatherPlace.name : weatherPlace ? 'Where you are' : 'Not set yet'}
        onPress={() => placeSheet.current?.present()}
      />
      <SettingLink
        label="Currency"
        value={[...new Set([currency, currencySymbol(currency)])].join(' ')}
        onPress={() => currencySheet.current?.present()}
      />
      <SettingLink
        label="Wardrobes"
        hint="Rename, reorder, storage"
        value={`${wardrobes.length}`}
        onPress={() => router.push('/wardrobes')}
      />
      <SettingLink
        label="Zone layout"
        hint={
          shown && zones.length > 0 ? `${shown.name}: ${zonesLine(zones).toLowerCase()}` : 'Rails, shelves, drawers'
        }
        onPress={() => router.push('/zones')}
      />
      <SettingLink
        label="Auto-laundry"
        hint={overridesSummary(autoLaundry)}
        onPress={() => laundrySheet.current?.present()}
      />
      <SettingLink
        label="Notifications"
        hint={notificationsSummary(planReminder, lendReminders)}
        onPress={() => notificationsSheet.current?.present()}
      />
      <SettingLink
        label="Back up & export"
        hint="A zip of your closet and photos"
        icon={Download}
        onPress={() => backupSheet.current?.present()}
      />
      <SettingLink
        label="Import a backup"
        hint="Replaces what’s on this phone"
        icon={Upload}
        onPress={() => importSheet.current?.present()}
      />
      <SettingLink
        label="Demo data"
        hint="Reload the sample wardrobe or start from scratch"
        onPress={() => resetSheet.current?.present()}
      />
      <SettingLink
        label="Design system"
        hint="Type, colour, buttons, chips, sheets"
        onPress={() => router.push('/design-system')}
      />

      <WeatherPlaceSheet ref={placeSheet} />
      <CurrencySheet ref={currencySheet} />
      <AutoLaundrySheet ref={laundrySheet} />
      <NotificationsSheet ref={notificationsSheet} now={now} />
      <BackupSheet ref={backupSheet} />
      <ImportSheet ref={importSheet} pieceCount={pieceCount} />
      <ResetSheet ref={resetSheet} />
    </View>
  );
}
