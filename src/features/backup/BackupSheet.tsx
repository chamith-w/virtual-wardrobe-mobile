import { Share } from 'lucide-react-native';
import { useState, type RefObject } from 'react';
import { View } from 'react-native';

import { Button, Sheet, Text, type SheetRef } from '@/components/ui';
import { haptics } from '@/lib/haptics';
import { toast } from '@/store/toast';

import { createBackup, estimateBackupBytes, shareBackup, type Backup } from './exportBackup';
import { countsLine, sizeLabel } from './manifest';
import { ProgressLine } from './ProgressLine';

type State =
  { step: 'idle' } | { step: 'working'; share: number } | { step: 'ready'; backup: Backup } | { step: 'failed' };

/** Measured when the sheet opens rather than on every render of the hub. */
function SizeNote() {
  const [bytes] = useState(() => {
    try {
      return estimateBackupBytes();
    } catch {
      return null;
    }
  });
  return bytes === null ? null : (
    <Text variant="caption" className="mt-3">
      About {sizeLabel(bytes)}.
    </Text>
  );
}

/** Me → Settings → Back up & export: the whole closet as one zip, handed to the share sheet. */
export function BackupSheet({ ref }: { ref: RefObject<SheetRef | null> }) {
  const [state, setState] = useState<State>({ step: 'idle' });

  const share = async (backup: Backup) => {
    try {
      await shareBackup(backup);
    } catch {
      haptics.warning();
      toast('Couldn’t open the share sheet', 'info');
    }
  };
  const start = async () => {
    setState({ step: 'working', share: 0 });
    try {
      const backup = await createBackup((s) => setState({ step: 'working', share: s }));
      haptics.statusChanged();
      setState({ step: 'ready', backup });
      await share(backup);
    } catch (error) {
      console.warn('[backup]', error);
      haptics.warning();
      setState({ step: 'failed' });
    }
  };

  return (
    <Sheet
      ref={ref}
      eyebrow="Settings"
      title={state.step === 'ready' ? 'Your backup is ready' : 'Back up your closet'}
      locked={state.step === 'working'}
      onDismiss={() => setState({ step: 'idle' })}
    >
      {state.step === 'ready' ? (
        <>
          <Text variant="bodySm" tone="muted">
            {countsLine(state.backup.manifest.counts)}, in {state.backup.name} ({sizeLabel(state.backup.bytes)}). Save
            it somewhere other than this phone.
          </Text>
          <View className="mt-5 gap-2.5">
            <Button label="Save or share again" icon={Share} fullWidth onPress={() => void share(state.backup)} />
            <Button label="Done" variant="secondary" fullWidth onPress={() => ref.current?.dismiss()} />
          </View>
        </>
      ) : (
        <>
          <Text variant="bodySm" tone="muted">
            One zip with every piece, outfit, wear log and trip, and all your photos. Keep it in Files or send it to
            yourself, then import it on this phone or a new one. Settings such as your theme aren’t included.
          </Text>
          {state.step === 'failed' ? (
            <Text variant="bodySm" tone="danger" className="mt-3" accessibilityLiveRegion="polite">
              That didn’t work. Check there’s free space on this phone and try again.
            </Text>
          ) : null}
          {state.step === 'working' ? (
            <View className="mt-6 pb-2">
              <ProgressLine label="Packing your closet" share={state.share} />
            </View>
          ) : (
            <>
              <SizeNote />
              <Button
                label={state.step === 'failed' ? 'Try again' : 'Create backup'}
                icon={Share}
                fullWidth
                className="mt-5"
                onPress={() => void start()}
              />
            </>
          )}
        </>
      )}
    </Sheet>
  );
}
