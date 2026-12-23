import { notificationAsync, NotificationFeedbackType } from 'expo-haptics';
import { useState } from 'react';

import { explain } from './rides';

/** Runs something that needs the server, with everything a form shows meanwhile. */
export function useAct() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  /** `otherwise` is what to say if it fails, for example "Couldn’t add the expense." */
  const act = async (action: () => Promise<void>, otherwise: string, done: () => void) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await action();
      notificationAsync(NotificationFeedbackType.Success).catch(() => {});
      done();
    } catch (error) {
      console.warn(otherwise, error);
      setProblem(explain(error, `${otherwise} Check your connection and try again.`));
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, setProblem, act };
}
