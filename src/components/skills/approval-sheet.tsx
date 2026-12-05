import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/ui/primary-button';
import { Colors, Type } from '@/constants/theme';
import type { ApprovalRequest, ApprovalResult } from '@/lib/skills/approval';
import { grantSkillAlwaysAllow } from '@/lib/skills/approval';

type Props = {
  request: (ApprovalRequest & { requestId: string }) | null;
  onResolve: (result: ApprovalResult) => void;
};

export function SkillApprovalSheet({ request, onResolve }: Props) {
  if (!request) return null;

  async function decide(approved: boolean, alwaysAllow = false) {
    if (approved && alwaysAllow) await grantSkillAlwaysAllow(request!.skillName);
    onResolve({
      approved,
      message: approved ? 'Approved.' : 'User rejected this action.',
    });
  }

  return (
    <Modal transparent animationType="fade" visible={Boolean(request)} onRequestClose={() => void decide(false)}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Allow this action?</Text>
          <Text style={styles.body}>{request.description}</Text>
          <Text style={styles.skill}>{request.skillName}</Text>
          <View style={styles.actions}>
            <PrimaryButton label="Reject" variant="ghost" onPress={() => void decide(false)} />
            <PrimaryButton label="Allow once" onPress={() => void decide(true)} />
          </View>
          <Pressable onPress={() => void decide(true, true)} style={styles.always}>
            <Text style={styles.alwaysText}>Always allow this skill</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  sheet: {
    backgroundColor: Colors.dark.bgRaised,
    borderRadius: 20,
    padding: 20,
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  title: { ...Type.title, color: Colors.dark.text, fontSize: 18 },
  body: { ...Type.body, color: Colors.dark.textMute },
  skill: { ...Type.meta, color: Colors.dark.accent },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  always: { alignItems: 'center', paddingVertical: 8 },
  alwaysText: { ...Type.meta, color: Colors.dark.textMute },
});
