import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Room for the status bar at the top of a `presentation: 'modal'` page. iOS
 * hangs those pages below it; on Android they fill the screen.
 */
export function useModalInset(): number {
  const { top } = useSafeAreaInsets();
  return Platform.OS === 'ios' ? 0 : top;
}
