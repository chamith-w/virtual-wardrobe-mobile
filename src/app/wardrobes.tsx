import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';

import { ManageWardrobesScreen } from '@/features/wardrobe/manage/ManageWardrobesScreen';

/** Rename, reorder, re-kind and delete wardrobes. A modal hosts its own sheets: the root's would open behind it. */
export default function WardrobesRoute() {
  return (
    <BottomSheetModalProvider>
      <ManageWardrobesScreen />
    </BottomSheetModalProvider>
  );
}
