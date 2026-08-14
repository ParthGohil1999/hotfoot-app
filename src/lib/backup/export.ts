import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';

import { exportAllJson, importAllJson } from '@/lib/storage/chats';

export async function exportBackup(): Promise<void> {
  const json = await exportAllJson();
  const file = new File(Paths.document, `wingman-backup-${Date.now()}.json`);
  file.write(json);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri);
  }
}

export async function importBackupFromString(raw: string): Promise<void> {
  await importAllJson(raw);
}
