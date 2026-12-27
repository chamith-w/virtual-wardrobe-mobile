import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';

/**
 * Screen option for a light or dark status bar. Expo Go on iOS can't set it per
 * screen (its Info.plist turns that off) and shows a red error if we try, so
 * there the root <StatusBar> does the job alone.
 */
export function screenStatusBar(style: 'light' | 'dark') {
  return Platform.OS === 'ios' && isRunningInExpoGo() ? {} : { statusBarStyle: style };
}
