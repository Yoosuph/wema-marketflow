import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DependencyList,
  type Dispatch,
  type SetStateAction
} from "react";

type ResourceLoader<T> = () => Promise<T>;

interface CachedResource {
  data: unknown;
  updatedAt: number;
}

const resourceCache = new WeakMap<ResourceLoader<unknown>, CachedResource>();

export interface ResourceState<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
  refreshing: boolean;
  reload: () => Promise<void>;
  setData: Dispatch<SetStateAction<T | null>>;
}

export function useResource<T>(
  loader: ResourceLoader<T>,
  dependencies: DependencyList = []
): ResourceState<T> {
  const cached = resourceCache.get(loader as ResourceLoader<unknown>);
  const [data, setResourceData] = useState<T | null>(
    () => (cached?.data as T | undefined) ?? null
  );
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(Boolean(cached));
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const setData = useCallback<Dispatch<SetStateAction<T | null>>>(
    (value) => {
      setResourceData((current) => {
        const next =
          typeof value === "function"
            ? (value as (previous: T | null) => T | null)(current)
            : value;
        if (next !== null) {
          resourceCache.set(loader as ResourceLoader<unknown>, {
            data: next,
            updatedAt: Date.now()
          });
        }
        return next;
      });
    },
    [loader]
  );

  const reload = useCallback(async () => {
    setError(null);
    setData((current) => {
      if (current) setRefreshing(true);
      else setLoading(true);
      return current;
    });

    try {
      const result = await loader();
      if (mounted.current) {
        resourceCache.set(loader as ResourceLoader<unknown>, {
          data: result,
          updatedAt: Date.now()
        });
        setResourceData(result);
      }
    } catch (caught) {
      if (mounted.current) {
        setError(
          caught instanceof Error
            ? caught
            : new Error("An unexpected error occurred.")
        );
      }
    } finally {
      if (mounted.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, dependencies);

  useEffect(() => {
    void reload();
  }, [reload]);

  return {
    data,
    error,
    loading,
    refreshing,
    reload,
    setData
  };
}

export function useCopyToClipboard(timeout = 1_800) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  const copy = useCallback(
    async (value: string) => {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), timeout);
    },
    [timeout]
  );

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    []
  );

  return { copied, copy };
}
