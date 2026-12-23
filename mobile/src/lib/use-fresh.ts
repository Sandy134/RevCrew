import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

/** Loads something every time the screen is shown. Give it a `load` that stays the same between renders. */
export function useFresh<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>(); // undefined until the first answer
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let stale = false;
      load()
        .then((found) => {
          if (stale) return;
          setData(found);
          setFailed(false);
        })
        .catch((error) => {
          if (stale) return;
          console.warn(`Loading failed (try ${attempt + 1}):`, error);
          setFailed(true);
        })
        .finally(() => {
          if (!stale) setRefreshing(false);
        });
      return () => {
        stale = true;
        setRefreshing(false);
      };
    }, [load, attempt]),
  );

  /** Loads again without showing it. */
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const refresh = () => {
    setRefreshing(true);
    reload();
  };
  return { data, failed, refreshing, refresh, reload };
}
