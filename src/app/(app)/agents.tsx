import { useEffect } from 'react';
import { router } from 'expo-router';

/** Legacy route — flows live in the unified Capabilities hub now. */
export default function FlowsRedirect() {
  useEffect(() => {
    router.replace('/(app)/tools?kind=flow' as never);
  }, []);
  return null;
}
