import { FolderOpen } from 'lucide-react-native';
import { useState, type RefObject } from 'react';
import { View } from 'react-native';

import { Button, Sheet, Text, type SheetRef } from '@/components/ui';
import { formatFullDay } from '@/lib/dates';
import { haptics } from '@/lib/haptics';

import { discardPicked } from './files';
import { pickBackup, restoreBackup, type PickedBackup } from './importBackup';
import { countsLine, IMPORT_PROBLEM_COPY, ImportError, sizeLabel } from './manifest';
import { ProgressLine } from './ProgressLine';

type State =
  | { step: 'idle'; problem?: string }
  | { step: 'picking' }
  | { step: 'confirm'; backup: PickedBackup }
  | { step: 'restoring'; share: number };

const explain = (error: unknown) => IMPORT_PROBLEM_COPY[error instanceof ImportError ? error.problem : 'failed'];

/** Me → Settings → Import a backup: pick, check, confirm, replace. The app reloads on the imported closet. */
export function ImportSheet({ ref, pieceCount }: { ref: RefObject<SheetRef | null>; pieceCount: number }) {
  const [state, setState] = useState<State>({ step: 'idle' });

  const pick = async () => {
    setState({ step: 'picking' });
    try {
      const backup = await pickBackup();
      setState(backup ? { step: 'confirm', backup } : { step: 'idle' });
    } catch (error) {
      console.warn('[import]', error);
      haptics.warning();
      setState({ step: 'idle', problem: explain(error) });
    }
  };
  const restore = async (backup: PickedBackup) => {
    setState({ step: 'restoring', share: 0 });
    try {
      // On success the app reloads, so there is no "done" state here.
      await restoreBackup(backup, (share) => setState({ step: 'restoring', share }));
    } catch (error) {
      console.warn('[import]', error);
      haptics.warning();
      setState({ step: 'idle', problem: explain(error) });
    }
  };

  const confirming = state.step === 'confirm' ? state.backup : null;
  return (
    <Sheet
      ref={ref}
      eyebrow="Settings"
      title={confirming ? 'Replace your closet?' : 'Import a backup'}
      locked={state.step === 'restoring' || state.step === 'picking'}
      onDismiss={() => {
        if (state.step === 'confirm') discardPicked(state.backup.file);
        setState({ step: 'idle' });
      }}
    >
      {confirming ? (
        <>
          <View className="rounded-md bg-surface-tinted p-4">
            <Text variant="bodySm" weight="semibold">
              Backup from {formatFullDay(new Date(confirming.manifest.createdAt))}
            </Text>
            <Text variant="caption" className="mt-1">
              {countsLine(confirming.manifest.counts)} · {sizeLabel(confirming.bytes)}
            </Text>
          </View>
          <Text variant="bodySm" tone="muted" className="mt-4">
            {pieceCount > 0
              ? `Everything on this phone now (${pieceCount} ${pieceCount === 1 ? 'piece' : 'pieces'}, outfits, logs and photos) is replaced by this backup. That can’t be undone, so back up first if you want to keep it.`
              : 'This backup becomes your closet on this phone.'}
          </Text>
          <View className="mt-5 gap-2.5">
            <Button
              label={pieceCount > 0 ? 'Replace all data' : 'Import'}
              variant={pieceCount > 0 ? 'danger' : 'primary'}
              fullWidth
              onPress={() => void restore(confirming)}
            />
            <Button label="Cancel" variant="secondary" fullWidth onPress={() => ref.current?.dismiss()} />
          </View>
        </>
      ) : (
        <>
          <Text variant="bodySm" tone="muted">
            Choose a zip made with Back up & export. It’s checked first, and you confirm before anything is replaced.
          </Text>
          {state.step === 'idle' && state.problem ? (
            <View className="mt-4 rounded-md bg-danger-soft p-4" accessibilityLiveRegion="polite">
              <Text variant="bodySm" tone="danger">
                {state.problem}
              </Text>
            </View>
          ) : null}
          {state.step === 'restoring' ? (
            <View className="mt-6 pb-2">
              <ProgressLine label="Unpacking your closet" share={state.share} />
            </View>
          ) : (
            <Button
              label={state.step === 'picking' ? 'Checking…' : 'Choose a backup'}
              icon={FolderOpen}
              fullWidth
              disabled={state.step === 'picking'}
              className="mt-5"
              onPress={() => void pick()}
            />
          )}
        </>
      )}
    </Sheet>
  );
}
