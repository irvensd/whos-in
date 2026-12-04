import { useRouter } from 'expo-router';
import { useEffect } from 'react';

export function ReturnHome() {
  const router = useRouter();

  useEffect(() => {
    router.dismissTo('/');
  }, [router]);

  return null;
}
