import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Problem } from '@/components/ui/problem';
import { pickRidePhoto } from '@/lib/photo';
import { ridePhoto, type RideDraft } from '@/lib/rides';

/** Optional. Without a photo the ride keeps the app's own look. */
export function RidePhotoField({ draft, onChange }: { draft: RideDraft; onChange: (change: Partial<RideDraft>) => void }) {
  const [failed, setFailed] = useState(false);
  const photo = ridePhoto({ photo_path: draft.photo });

  const pick = async () => {
    setFailed(false);
    try {
      const picked = await pickRidePhoto();
      if (picked) onChange({ photo: picked });
    } catch (error) {
      console.warn('Could not use that photo:', error);
      setFailed(true);
    }
  };

  return (
    <View>
      <Text className="mb-2 font-strong text-base text-slate-300">Ride photo (optional)</Text>
      {photo ? (
        <View className="overflow-hidden rounded-3xl border border-slate-700 bg-surface">
          <Pressable accessibilityRole="button" accessibilityLabel="Change the ride photo" onPress={pick} className="active:opacity-80">
            <Image source={photo} transition={250} style={{ width: '100%', aspectRatio: 16 / 9 }} />
            <View className="absolute bottom-3 left-3 h-10 flex-row items-center rounded-full bg-[#0D0F12CC] px-4">
              <Icon source={require('../../../assets/images/icons/camera.svg')} size={18} />
              <Text className="ml-2 font-strong text-sm text-crisp">Change</Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove the ride photo"
            onPress={() => onChange({ photo: null })}
            hitSlop={8}
            className="absolute right-3 top-3 h-10 w-10 items-center justify-center rounded-full bg-[#0D0F12CC] active:opacity-70">
            <Icon source={require('../../../assets/images/icons/close.svg')} size={20} />
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={pick}
          className="min-h-20 flex-row items-center rounded-2xl border-2 border-dashed border-slate-600 px-5 py-3 active:opacity-70">
          <Icon source={require('../../../assets/images/icons/camera.svg')} size={26} color="#FF5A1F" />
          <View className="ml-4 flex-1">
            <Text className="font-strong text-lg text-crisp">Add a photo</Text>
            <Text className="font-body text-sm text-slate-300">Shown on the ride and its chat</Text>
          </View>
        </Pressable>
      )}
      <Problem text={failed ? 'Couldn’t use that photo. Try another one.' : undefined} />
    </View>
  );
}
