import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';

import { withTimeout } from './request';
import { supabase } from './supabase';

const UPLOAD_TIMEOUT_MS = 45_000;

type Bucket = 'avatars' | 'ride-photos';

/** Both let the rider pick and crop a photo. They return a small JPEG as a data URI, or null if they cancel. */
export const pickProfilePhoto = () => pickPhoto(512, 512);
export const pickRidePhoto = () => pickPhoto(1080, 608);

async function pickPhoto(width: number, height: number): Promise<string | null> {
  const picked = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [width, height], quality: 1 });
  if (picked.canceled) return null;

  // Browsers have no crop screen, so take the middle there. On the phone it already has the right shape.
  const asset = picked.assets[0];
  const scale = Math.min(asset.width / width, asset.height / height);
  const crop = { width: Math.floor(width * scale), height: Math.floor(height * scale) };
  const image = await ImageManipulator.manipulate(asset.uri)
    .crop({ originX: Math.floor((asset.width - crop.width) / 2), originY: Math.floor((asset.height - crop.height) / 2), ...crop })
    .resize({ width, height })
    .renderAsync();
  const { base64 } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  if (!base64) throw new Error('The photo could not be read');
  return PREFIX + base64.replace(/^data:[^,]*,/, '');
}

const PREFIX = 'data:image/jpeg;base64,';

/** True for a photo that was just picked and isn't uploaded yet. */
export const isNewPhoto = (photo: string) => photo.startsWith(PREFIX);

const photoBytes = (photo: string) => Uint8Array.from(atob(photo.slice(PREFIX.length)), (char) => char.charCodeAt(0)).buffer;

/** Returns its path. Every photo gets a new name, so phones that saved the old one don't keep showing it. */
export async function uploadPhoto(bucket: Bucket, userId: string, photo: string) {
  const path = `${userId}/${Date.now()}.jpg`;
  const { error } = await withTimeout(
    () => supabase.storage.from(bucket).upload(path, photoBytes(photo), { contentType: 'image/jpeg', cacheControl: '31536000' }),
    UPLOAD_TIMEOUT_MS,
  );
  if (error) throw error;
  return path;
}

export const photoUrl = (bucket: Bucket, path: string) => supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
