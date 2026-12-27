import { useLocalSearchParams } from 'expo-router';

import { PackingScreen } from '@/features/packing/PackingScreen';

/** One trip's packing list (Me → Packing, Today's trip card). */
export default function TripPackingRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PackingScreen key={id} id={id} />;
}
