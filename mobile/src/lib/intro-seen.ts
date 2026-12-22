import 'expo-sqlite/localStorage/install';

// Kept in the app's own storage, so it survives restarts and updates and is wiped on uninstall.
const KEY = 'revcrew.introSeen';

export const hasSeenIntro = () => localStorage.getItem(KEY) === '1';
export const markIntroSeen = () => localStorage.setItem(KEY, '1');
