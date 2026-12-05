import { getSetting, setSetting } from '@/lib/storage/db';
import { essentialModelSlugs } from '@/lib/onboarding/essential-models';
import { listInstalled } from '@/lib/models/registry';

const ONBOARDING_MODELS_KEY = 'onboarding.modelsDone';

export async function getOnboardingModelsComplete(): Promise<boolean> {
  const v = await getSetting(ONBOARDING_MODELS_KEY).catch(() => null);
  if (v === '1') return true;
  const need = essentialModelSlugs();
  const have = new Set((await listInstalled().catch(() => [])).map((r) => r.slug));
  if (need.every((slug) => have.has(slug))) {
    await setOnboardingModelsComplete();
    return true;
  }
  return false;
}

export async function setOnboardingModelsComplete(): Promise<void> {
  await setSetting(ONBOARDING_MODELS_KEY, '1');
}
