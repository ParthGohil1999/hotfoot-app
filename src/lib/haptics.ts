import * as Haptics from 'expo-haptics';

type Impact = 'light' | 'medium' | 'heavy';

/** Native haptics may be missing in a stale dev client — never block send on that. */
export function impact(style: Impact = 'light') {
  try {
    const kind =
      style === 'heavy'
        ? Haptics.ImpactFeedbackStyle.Heavy
        : style === 'medium'
          ? Haptics.ImpactFeedbackStyle.Medium
          : Haptics.ImpactFeedbackStyle.Light;
    void Haptics.impactAsync(kind).catch(() => {});
  } catch {
    /* ExpoHaptics not linked in this binary */
  }
}

export function selection() {
  try {
    void Haptics.selectionAsync().catch(() => {});
  } catch {
    /* ExpoHaptics not linked in this binary */
  }
}
