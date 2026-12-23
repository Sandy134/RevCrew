import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';

import { isNewPhoto, photoBytes } from './photo';
import { toUpdate, type Draft, type Profile } from './rider';
import { useSession } from './session';
import { supabase } from './supabase';

const CACHE_KEY = 'revcrew.profile';
const TIMEOUT_MS = 15_000;
const PHOTO_TIMEOUT_MS = 45_000;

type ProfileState = {
  /** Null while signed out, or until the profile has been loaded for the first time on this phone. */
  profile: Profile | null;
  /** True when there is nothing to show because loading failed. */
  failed: boolean;
  retry: () => void;
  /** Only call this with a draft that has no problems. */
  save: (draft: Draft) => Promise<void>;
};

const ProfileContext = createContext<ProfileState | null>(null);

export function useProfile() {
  const state = use(ProfileContext);
  if (!state) throw new Error('useProfile needs a ProfileProvider above it');
  return state;
}

export function ProfileProvider({ children }: PropsWithChildren) {
  const userId = useSession()?.user.id;
  // Starts from the copy on this phone, so the app opens instantly and without signal.
  const [loaded, setLoaded] = useState(readCache);
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const saves = useRef(0);

  useEffect(() => {
    if (!userId) return;
    let stale = false;
    const savesBefore = saves.current;
    fetchProfile(userId)
      .then((profile) => {
        // Anything saved in the meantime is newer than this answer.
        if (stale || saves.current !== savesBefore) return;
        writeCache(profile);
        setLoaded(profile);
      })
      .catch((error) => {
        if (stale) return;
        console.warn('Could not load the profile:', error);
        setFailedFor(userId);
      });
    return () => {
      stale = true;
    };
  }, [userId, attempt]);

  const retry = useCallback(() => {
    setFailedFor(null);
    setAttempt((n) => n + 1);
  }, []);

  const save = useCallback(
    async (draft: Draft) => {
      if (!userId) throw new Error('Not signed in');
      const photo = draft.photo && isNewPhoto(draft.photo) ? await uploadPhoto(userId, draft.photo) : draft.photo;
      const update = { ...toUpdate(draft), avatar_url: photo };
      const { data, error } = await withTimeout((signal) =>
        supabase.from('profiles').update(update).eq('id', userId).select('*').abortSignal(signal).single<Profile>(),
      );
      if (error) throw error;
      saves.current += 1;
      writeCache(data);
      setLoaded(data);
      deleteOldPhotos(userId, photo).catch((problem) => console.warn('Could not delete old photos:', problem));
    },
    [userId],
  );

  const profile = userId && loaded?.id === userId ? loaded : null;
  const failed = !profile && failedFor !== null && failedFor === userId;
  const state = useMemo(() => ({ profile, failed, retry, save }), [profile, failed, retry, save]);
  return <ProfileContext value={state}>{children}</ProfileContext>;
}

async function fetchProfile(userId: string) {
  const { data, error } = await withTimeout((signal) =>
    supabase.from('profiles').select('*').eq('id', userId).abortSignal(signal).single<Profile>(),
  );
  if (error) throw error;
  return data;
}

/** Every photo gets a new name, so phones that saved the old one don't keep showing it. */
async function uploadPhoto(userId: string, photo: string) {
  const path = `${userId}/${Date.now()}.jpg`;
  const { error } = await withTimeout(
    () => supabase.storage.from('avatars').upload(path, photoBytes(photo), { contentType: 'image/jpeg', cacheControl: '31536000' }),
    PHOTO_TIMEOUT_MS,
  );
  if (error) throw error;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

/** Removes everything in the rider's own photo folder except the photo in use. */
async function deleteOldPhotos(userId: string, inUse: string | null) {
  const { data, error } = await supabase.storage.from('avatars').list(userId);
  if (error) throw error;
  const old = data.filter(({ name }) => !inUse?.endsWith(`/${userId}/${name}`)).map(({ name }) => `${userId}/${name}`);
  if (old.length === 0) return;
  const removed = await supabase.storage.from('avatars').remove(old);
  if (removed.error) throw removed.error;
}

/** Weak signal can leave a request hanging forever, so give up after a while. */
async function withTimeout<T>(request: (signal: AbortSignal) => PromiseLike<T>, ms = TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('Timed out'));
      controller.abort();
    }, ms);
  });
  try {
    return await Promise.race([request(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function readCache(): Profile | null {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Profile | null;
  } catch {
    return null;
  }
}

const writeCache = (profile: Profile) => localStorage.setItem(CACHE_KEY, JSON.stringify(profile));

/** Called on sign-out, so the profile doesn't stay on the phone. */
export const clearSavedProfile = () => localStorage.removeItem(CACHE_KEY);
