import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { useLocalSearchParams } from 'expo-router';

import { TripFormScreen } from '@/features/packing/TripFormScreen';

/** `/trip/new` adds a trip; any other id edits it. The modal hosts its own sheets (the calendars). */
export default function TripRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <BottomSheetModalProvider>
      <TripFormScreen key={id} id={id === 'new' ? null : id} />
    </BottomSheetModalProvider>
  );
}
