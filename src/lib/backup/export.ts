import { File, Paths } from 'expo-file-system';

import { exportAllJson, importAllJson } from '@/lib/storage/chats';

export async function exportBackup(): Promise<void> {
  const json = await exportAllJson();
  const file = new File(Paths.document, `wingman-backup-${Date.now()}.json`);
  file.write(json);
  try {
    const Sharing = await import('expo-sharing');
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri);
    }
  } catch {
    /* file is still on device if the share sheet native module is missing */
  }
}

export async function importBackupFromString(raw: string): Promise<void> {
  await importAllJson(raw);
}
