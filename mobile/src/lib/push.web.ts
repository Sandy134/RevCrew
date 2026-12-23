import type { PushPermission } from './push';

// Browsers are only used for testing on the PC, without push alerts.
export const pushPermission = async (): Promise<PushPermission> => 'on';
export const askForPush = pushPermission;
export const registerPhone = async () => false;
export const forgetPhone = async () => {};
export const usePush = (_ready: boolean) => {};
