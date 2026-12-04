import TokyoFoodApp from '@/components/TokyoFoodApp';
import { getAllRestaurants, getSyncStatus } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [restaurants, status] = await Promise.all([getAllRestaurants(), getSyncStatus()]);
  return (
    <TokyoFoodApp
      initialRestaurants={restaurants}
      initialStatus={status}
      initialNowIso={new Date().toISOString()}
    />
  );
}
