import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Slides up over the screen. A tap outside it or the back button closes it. */
export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: '#000000B3' }]} />
        <Animated.View entering={SlideInDown.duration(280)} style={{ flexShrink: 1, marginTop: insets.top + 24 }}>
          <View className="w-full max-w-[480px] shrink self-center rounded-t-[32px] border-t border-slate-700 bg-surface">
            <View className="mt-3 h-1.5 w-12 self-center rounded-full bg-slate-600" />
            <ScrollView
              className="shrink"
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ padding: 24, paddingBottom: insets.bottom + 24 }}>
              {children}
            </ScrollView>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
