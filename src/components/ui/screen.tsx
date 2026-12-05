import { type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { MeshBackground } from '@/components/shell/mesh-bg';
import { Colors } from '@/constants/theme';

type Props = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  mesh?: boolean;
  meshVivid?: boolean;
};

export function Screen({ children, style, mesh = false, meshVivid = true }: Props) {
  return (
    <View style={[styles.root, style]}>
      <StatusBar style="light" />
      {mesh ? <MeshBackground vivid={meshVivid} /> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.dark.background,
  },
});
