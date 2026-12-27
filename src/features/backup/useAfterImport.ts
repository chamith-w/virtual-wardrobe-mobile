import { useEffect } from 'react';

import { syncLendReminders } from '@/features/notifications/lendReminders';
import { usePreferences } from '@/store/preferences';
import { toast } from '@/store/toast';

import { takeImportNote } from './importBackup';

/** First launch after an import: says so, and schedules the reminders the imported pieces carry. */
export function useAfterImport() {
  useEffect(() => {
    const pieces = takeImportNote();
    if (pieces === null) return;
    toast(`Backup imported · ${pieces} ${pieces === 1 ? 'piece' : 'pieces'}`);
    void syncLendReminders(usePreferences.getState().lendReminders);
  }, []);
}
