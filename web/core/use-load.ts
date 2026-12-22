// Loads data for a screen and tracks loading and error states.
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { http } from './http.ts';

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : 'Coś poszło nie tak. Spróbuj ponownie za chwilę.';
}

export function useLoad<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  // Keeps the old data on screen while reloading; ignores answers that arrive out of order.
  const reload = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const next = await http.get<T>(url);
      if (turn !== latest.current) return;
      setData(next);
      setError(null);
    } catch (err) {
      if (turn === latest.current) setError(errorText(err));
    }
  }, [url]);
  useEffect(() => {
    void reload();
    return () => {
      latest.current++;
    };
  }, [reload]);
  return { data, error, reload };
}

// Runs one action at a time and keeps its error message.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}
