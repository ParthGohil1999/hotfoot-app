import { StyleSheet, TextInput, type TextInputProps } from 'react-native';

import { Colors, Radius } from '@/constants/theme';

export function Field(props: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={Colors.dark.textSecondary}
      selectionColor={Colors.dark.accent}
      {...props}
      style={[styles.field, props.style]}
    />
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 52,
    borderRadius: Radius.card,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: Colors.dark.text,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    fontSize: 16,
  },
});
