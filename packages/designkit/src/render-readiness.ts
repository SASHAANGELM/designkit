import { createContext, useContext, useLayoutEffect } from "react";

export const RenderReadinessContext = createContext<Set<object> | null>(null);

export function useRenderReady(ready: boolean): void {
  const pending = useContext(RenderReadinessContext);
  useLayoutEffect(() => {
    if (!pending || ready) return;
    const blocker = {};
    pending.add(blocker);
    return () => {
      pending.delete(blocker);
    };
  }, [pending, ready]);
}
