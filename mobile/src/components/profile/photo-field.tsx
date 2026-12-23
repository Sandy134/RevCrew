import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { pickProfilePhoto } from '@/lib/photo';
import type { Draft } from '@/lib/rider';

import { Avatar } from './avatar';

export function PhotoField({ draft, onChange }: { draft: Draft; onChange: (change: Partial<Draft>) => void }) {
  const [failed, setFailed] = useState(false);

  const pick = async () => {
    setFailed(false);
    try {
      const photo = await pickProfilePhoto();
      if (photo) onChange({ photo });
    } catch (error) {
      console.warn('Could not use that photo:', error);
      setFailed(true);
    }
  };

  return (
    <View>
      <View className="flex-row items-center">
        <Pressable accessibilityRole="button" accessibilityLabel="Choose a profile photo" onPress={pick} className="active:opacity-80">
          <Avatar photo={draft.photo} name={draft.nickname || draft.fullName} />
          <View className="absolute -bottom-1 -right-1 h-10 w-10 items-center justify-center rounded-full border-4 border-asphalt bg-rev">
            <Icon source={require('../../../assets/images/icons/camera.svg')} size={18} color="#0D0F12" />
          </View>
        </Pressable>
        <View className="ml-4 flex-1 items-start">
          <TextButton label={draft.photo ? 'Change photo' : 'Add a photo'} color="text-rev" onPress={pick} />
          {draft.photo && <TextButton label="Remove photo" color="text-slate-300" onPress={() => onChange({ photo: null })} />}
        </View>
      </View>
      {failed && (
        <Text accessibilityLiveRegion="polite" className="mt-3 font-body text-sm text-orange-300">
          Couldn’t use that photo. Try another one.
        </Text>
      )}
    </View>
  );
}

function TextButton({ label, color, onPress }: { label: string; color: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="h-12 justify-center px-2 active:opacity-70">
      <Text className={`font-strong text-base ${color}`}>{label}</Text>
    </Pressable>
  );
}
