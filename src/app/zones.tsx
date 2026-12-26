import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';

import { ZoneLayoutScreen } from '@/features/wardrobe/manage/ZoneLayoutScreen';

/** Rename, reorder, add and remove the zones of each wardrobe. A modal hosts its own sheets: the root's would open behind it. */
export default function ZonesRoute() {
  return (
    <BottomSheetModalProvider>
      <ZoneLayoutScreen />
    </BottomSheetModalProvider>
  );
}
