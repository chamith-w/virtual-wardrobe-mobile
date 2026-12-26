import { useLocalSearchParams } from 'expo-router';

import { AddFlow } from '@/features/add/AddFlow';

/** The "+" flow: capture → magic cutout → details → fly-in (features/add). `?to=wishlist` saves wishes instead. */
export default function AddRoute() {
  const { to } = useLocalSearchParams<{ to?: string }>();
  return <AddFlow to={to === 'wishlist' ? 'wishlist' : 'wardrobe'} />;
}
