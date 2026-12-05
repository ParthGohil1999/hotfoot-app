import AsyncStorage from '@react-native-async-storage/async-storage';

const TOOLS_ENABLED_KEY = 'wingman.chat.toolsEnabled';
const TURN_SKILL_KEYS_KEY = 'wingman.chat.turnSkillKeys';

export async function getChatToolsEnabled(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(TOOLS_ENABLED_KEY);
    return v !== '0';
  } catch {
    return true;
  }
}

export async function setChatToolsEnabled(on: boolean): Promise<void> {
  await AsyncStorage.setItem(TOOLS_ENABLED_KEY, on ? '1' : '0');
}

/** Optional per-turn skill restriction (catalogKey strings). Empty = all enabled skills. */
export async function getTurnSkillKeys(): Promise<Set<string> | undefined> {
  try {
    const raw = await AsyncStorage.getItem(TURN_SKILL_KEYS_KEY);
    if (!raw) return undefined;
    const arr = JSON.parse(raw) as string[];
    return new Set(arr);
  } catch {
    return undefined;
  }
}

export async function setTurnSkillKeys(keys: string[] | null): Promise<void> {
  if (!keys?.length) {
    await AsyncStorage.removeItem(TURN_SKILL_KEYS_KEY);
    return;
  }
  await AsyncStorage.setItem(TURN_SKILL_KEYS_KEY, JSON.stringify(keys));
}
