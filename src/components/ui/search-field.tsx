import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { Colors, Radius } from '@/constants/theme';

export function SearchField({ style, ...props }: TextInputProps) {
  return (
    <View style={styles.wrap}>
      <Ionicons name="search" size={18} color={Colors.dark.textMute} />
      <TextInput
        placeholderTextColor={Colors.dark.textMute}
        selectionColor={Colors.dark.info}
        {...props}
        style={[styles.input, style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    borderRadius: Radius.pill,
    paddingHorizontal: 14,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  input: {
    flex: 1,
    color: Colors.dark.text,
    fontSize: 15,
    paddingVertical: 10,
  },
});
