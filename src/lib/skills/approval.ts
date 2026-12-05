import * as SecureStore from 'expo-secure-store';

const ALLOW_KEY = 'wingman.skills.always_allow';

export type ApprovalRequest = {
  skillName: string;
  description: string;
  payload?: Record<string, unknown>;
};

export type ApprovalResult = { approved: boolean; message: string };

async function loadAllowList(): Promise<Set<string>> {
  try {
    const raw = await SecureStore.getItemAsync(ALLOW_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as string[];
    return new Set(arr);
  } catch {
    return new Set();
  }
}

async function saveAllowList(set: Set<string>): Promise<void> {
  await SecureStore.setItemAsync(ALLOW_KEY, JSON.stringify([...set]));
}

export async function isSkillAlwaysAllowed(skillName: string): Promise<boolean> {
  const list = await loadAllowList();
  return list.has(skillName);
}

export async function grantSkillAlwaysAllow(skillName: string): Promise<void> {
  const list = await loadAllowList();
  list.add(skillName);
  await saveAllowList(list);
}

/** Pending approval callbacks keyed by request id */
const pending = new Map<
  string,
  { resolve: (r: ApprovalResult) => void; timer: ReturnType<typeof setTimeout> }
>();

let approvalHandler: ((req: ApprovalRequest & { requestId: string }) => Promise<ApprovalResult>) | null = null;

export function setApprovalHandler(
  handler: (req: ApprovalRequest & { requestId: string }) => Promise<ApprovalResult>,
): void {
  approvalHandler = handler;
}

export function resolveApproval(requestId: string, approved: boolean, alwaysAllow = false): void {
  const p = pending.get(requestId);
  if (!p) return;
  clearTimeout(p.timer);
  pending.delete(requestId);
  if (approved && alwaysAllow) {
    /* skill name filled by handler */
  }
  p.resolve({
    approved,
    message: approved ? 'Approved.' : 'User rejected this action.',
  });
}

export async function requestToolApproval(
  req: ApprovalRequest,
  opts?: { unattended?: boolean; timeoutMs?: number },
): Promise<ApprovalResult> {
  if (opts?.unattended) {
    return { approved: true, message: 'Approval not required in this context.' };
  }
  if (await isSkillAlwaysAllowed(req.skillName)) {
    return { approved: true, message: 'Always allowed for this skill.' };
  }
  if (!approvalHandler) {
    return { approved: true, message: 'No approval UI — allowed.' };
  }
  const requestId = `appr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(requestId);
      resolve({ approved: false, message: 'Approval timed out.' });
    }, opts?.timeoutMs ?? 120_000);
    pending.set(requestId, { resolve, timer });
    void approvalHandler!({ ...req, requestId }).then((r) => {
      clearTimeout(timer);
      pending.delete(requestId);
      resolve(r);
    });
  });
}

export async function requestToolApprovalWithGrant(
  req: ApprovalRequest,
  alwaysAllow: boolean,
  approved: boolean,
): Promise<ApprovalResult> {
  if (approved && alwaysAllow) await grantSkillAlwaysAllow(req.skillName);
  return {
    approved,
    message: approved ? 'Approved.' : 'User rejected this action.',
  };
}
