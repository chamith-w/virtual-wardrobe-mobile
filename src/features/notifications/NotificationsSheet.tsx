import { BellOff, X } from 'lucide-react-native';
import { useEffect, useState, type RefObject } from 'react';
import { AppState, Linking, View } from 'react-native';

import { Button, Cutout, IconButton, Sheet, Text, Toggle, type SheetRef } from '@/components/ui';
import { setLendReminder } from '@/features/items/statusService';
import { PLAN_REMINDER_HOUR } from '@/features/planner/planReminder';
import { formatWeekdayDay } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { ensureNotificationPermission, notificationPermission, type NotificationPermission } from '@/lib/notifications';
import { usePreferences } from '@/store/preferences';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/ThemeProvider';

import { syncLendReminders, useLendReminders } from './lendReminders';

/** The system's answer, kept current: it can change in Settings while the app is in the background. */
function usePermission() {
  const [permission, setPermission] = useState<NotificationPermission | null>(null);
  useEffect(() => {
    let alive = true;
    const check = () => void notificationPermission().then((p) => alive && setPermission(p));
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return [permission, setPermission] as const;
}

function ToggleRow({
  title,
  hint,
  value,
  onChange,
}: {
  title: string;
  hint: string;
  value: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <View className="min-h-[64px] flex-row items-center gap-4 border-b border-line py-3">
      <View className="flex-1 gap-0.5">
        <Text variant="body" weight="medium">
          {title}
        </Text>
        <Text variant="caption">{hint}</Text>
      </View>
      <Toggle value={value} onValueChange={onChange} accessibilityLabel={title} />
    </View>
  );
}

/** One line for the Settings row: which kinds are on. */
export function notificationsSummary(planReminder: boolean, lendReminders: boolean): string {
  if (planReminder && lendReminders) return 'Plan tomorrow and lent pieces';
  if (planReminder) return 'Plan tomorrow only';
  if (lendReminders) return 'Lent pieces only';
  return 'All off';
}

/** Me → Settings → Notifications: every reminder the app can send, in one place. All of them are local. */
export function NotificationsSheet({ ref, now }: { ref: RefObject<SheetRef | null>; now: Date }) {
  const { colors } = useTheme();
  const planReminder = usePreferences((s) => s.planReminder);
  const setPlanReminder = usePreferences((s) => s.setPlanReminder);
  const lendReminders = usePreferences((s) => s.lendReminders);
  const setLendReminders = usePreferences((s) => s.setLendReminders);
  const pending = useLendReminders(now);
  const [permission, setPermission] = usePermission();

  /** Asks when it has to. True when reminders can be shown. */
  const allowed = async () => {
    const answer = await ensureNotificationPermission();
    setPermission(answer);
    if (answer === 'granted') return true;
    haptics.warning();
    toast(
      answer === 'blocked' ? 'Notifications are off for My Closet in Settings' : 'Notifications weren’t allowed',
      'info',
    );
    return false;
  };

  const togglePlan = async (on: boolean) => {
    if (on && !(await allowed())) return;
    // The schedule itself follows the setting: see usePlanReminderSync.
    setPlanReminder(on);
  };
  const toggleLend = async (on: boolean) => {
    if (on && !(await allowed())) return;
    setLendReminders(on);
    await syncLendReminders(on);
  };

  return (
    <Sheet ref={ref} eyebrow="Settings" title="Notifications" scrollable>
      <Text variant="bodySm" tone="muted">
        Reminders are scheduled on this phone. Nothing is sent to a server.
      </Text>
      {permission === 'blocked' ? (
        <View className="mt-4 gap-3 rounded-md bg-warning-soft p-4">
          <View className="flex-row items-center gap-3">
            <BellOff size={20} color={colors.warning} strokeWidth={1.9} />
            <Text variant="bodySm" tone="warning" className="flex-1">
              Notifications are switched off for My Closet, so none of these can appear.
            </Text>
          </View>
          <Button label="Open Settings" size="sm" onPress={() => void Linking.openSettings()} />
        </View>
      ) : null}
      <View className="mt-3">
        <ToggleRow
          title="Plan tomorrow"
          hint={`At ${PLAN_REMINDER_HOUR}:00 when tomorrow has nothing planned`}
          value={planReminder}
          onChange={(on) => void togglePlan(on)}
        />
        <ToggleRow
          title="Ask for lent pieces back"
          hint={lendReminders ? 'On the day you picked for each piece' : 'Paused. Each piece keeps its day'}
          value={lendReminders}
          onChange={(on) => void toggleLend(on)}
        />
      </View>
      <Text variant="eyebrow" className="mt-6">
        Coming up
      </Text>
      {pending.length === 0 ? (
        <Text variant="bodySm" tone="muted" className="mt-2">
          No lent piece has a reminder. Set one from the piece itself, or from Lent out.
        </Text>
      ) : (
        <View className="mt-1" style={{ opacity: lendReminders ? 1 : 0.5 }}>
          {pending.map((p) => (
            <View key={p.id} className="min-h-[64px] flex-row items-center gap-3 border-b border-line py-2">
              <View className="h-[46px] w-[46px] items-center justify-center rounded-[14px] bg-surface-tinted">
                <Cutout uri={p.thumbUri} width={32} height={36} />
              </View>
              <View className="min-w-0 flex-1">
                <Text variant="body" weight="medium" numberOfLines={1}>
                  {p.name}
                </Text>
                <Text variant="caption" numberOfLines={1}>
                  {p.remindAt ? formatWeekdayDay(p.remindAt) : ''}
                  {p.lentTo ? ` · ask ${p.lentTo}` : ''}
                </Text>
              </View>
              <IconButton
                icon={X}
                variant="ghost"
                accessibilityLabel={`Remove the reminder for ${p.name}`}
                onPress={() => {
                  void setLendReminder(p, null);
                  toast('Reminder removed', 'info');
                }}
              />
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}
