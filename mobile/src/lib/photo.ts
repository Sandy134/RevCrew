import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';

const SIZE = 512;

/** Lets the rider pick and crop a photo. Returns a small square JPEG as a data URI, or null if they cancel. */
export async function pickProfilePhoto(): Promise<string | null> {
  const picked = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (picked.canceled) return null;

  // Browsers have no crop screen, so take the middle there. On the phone it is already square.
  const { uri, width, height } = picked.assets[0];
  const side = Math.min(width, height);
  const image = await ImageManipulator.manipulate(uri)
    .crop({ originX: Math.floor((width - side) / 2), originY: Math.floor((height - side) / 2), width: side, height: side })
    .resize({ width: SIZE, height: SIZE })
    .renderAsync();
  const { base64 } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  if (!base64) throw new Error('The photo could not be read');
  return PREFIX + base64.replace(/^data:[^,]*,/, '');
}

const PREFIX = 'data:image/jpeg;base64,';

/** True for a photo that was just picked and isn't uploaded yet. */
export const isNewPhoto = (photo: string) => photo.startsWith(PREFIX);

export const photoBytes = (photo: string) => Uint8Array.from(atob(photo.slice(PREFIX.length)), (char) => char.charCodeAt(0)).buffer;
