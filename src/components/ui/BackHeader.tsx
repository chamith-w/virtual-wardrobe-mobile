import { router, type Href } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { IconButton } from './IconButton';
import { Text } from './Text';

/** Top of a pushed screen: back, title, and an optional control at the end. */
export function BackHeader({
  title,
  fallback = '/me',
  trailing,
}: {
  title?: string;
  /** Where back goes when there's nothing behind (opened from a link). */
  fallback?: Href;
  trailing?: ReactNode;
}) {
  const back = () => (router.canGoBack() ? router.back() : router.replace(fallback));
  return (
    <View className="flex-row items-center gap-3 px-4">
      <IconButton icon={ChevronLeft} accessibilityLabel="Back" onPress={back} />
      <View className="min-w-0 flex-1">
        {title ? (
          <Text
            variant="display2"
            style={{ fontSize: 30, lineHeight: 34 }}
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityRole="header"
          >
            {title}
          </Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}
