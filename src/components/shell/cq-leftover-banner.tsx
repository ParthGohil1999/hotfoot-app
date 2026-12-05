import { useEffect, useState } from 'react';
import { Alert } from 'react-native';

import { Banner } from '@/components/ui/banner';
import { PrimaryButton } from '@/components/ui/primary-button';
import { leftoverCqPresent, wipeLegacyCq } from '@/lib/models/registry';

export function CqLeftoverBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    void leftoverCqPresent().then(setShow);
  }, []);

  if (!show) return null;

  return (
    <Banner
      tone="warn"
      icon="warning-outline"
      title="Leftover Cactus files"
      body="Old CQ bundles cannot run in ExecuTorch. Delete them, then Get .pte models."
      action={
        <PrimaryButton
          label="Delete"
          variant="ghost"
          onPress={() => {
            Alert.alert('Delete leftover CQ files?', 'Installed ExecuTorch models stay. You will re-Get .pte packs.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  await wipeLegacyCq();
                  setShow(false);
                },
              },
            ]);
          }}
        />
      }
    />
  );
}
