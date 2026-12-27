import { SkiaViewNativeId } from '@shopify/react-native-skia/src/views/SkiaViewNativeId';

import { firstViewId } from './view-ids';

/**
 * Skia 2.14 remembers the ids of closed canvases for as long as the app runs
 * and ignores drawings sent to them. Its ids restart at 1000 on every in-app
 * reload (after importing a backup, or in development), so new canvases reuse
 * closed ids and stay blank. Import this before anything draws. It can go once
 * Skia clears that list on reload.
 */
SkiaViewNativeId.current = firstViewId(Date.now());
