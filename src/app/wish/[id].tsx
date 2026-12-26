import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { useLocalSearchParams } from 'expo-router';

import { WishScreen } from '@/features/wishlist/WishScreen';

/** `/wish/new` adds one (`?from=link` leads with the address); any other id shows that wish. The modal hosts its own sheets. */
export default function WishRoute() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  return (
    <BottomSheetModalProvider>
      <WishScreen key={id} id={id === 'new' ? null : id} byLink={from === 'link'} />
    </BottomSheetModalProvider>
  );
}
