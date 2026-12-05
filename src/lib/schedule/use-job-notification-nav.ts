import { useEffect } from 'react';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

import { parseJobNotification } from '@/lib/schedule/notifications';

/** Deep-link notification taps to the schedule that needs input. */
export function useJobNotificationNavigation() {
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const { jobId } = parseJobNotification(response.notification.request.content.data as Record<string, unknown>);
      if (jobId) router.push(`/(app)/job-detail?jobId=${jobId}` as never);
    });
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response) return;
      const { jobId } = parseJobNotification(response.notification.request.content.data as Record<string, unknown>);
      if (jobId) router.push(`/(app)/job-detail?jobId=${jobId}` as never);
    });
    return () => sub.remove();
  }, []);
}
