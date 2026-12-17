/** Unsubscribes a listener. */
export type Off = () => void;

/** A small typed event emitter. Listener errors never escape into the caller. */
export interface Emitter<M> {
  on<K extends keyof M>(type: K, fn: (detail: M[K]) => void): Off;
  /** Calls every listener. Returns false if a listener called `preventDefault()`. */
  emit<K extends keyof M>(type: K, detail: M[K], cancelable?: boolean): boolean;
  /** True if anything listens to `type`. */
  has(type: keyof M): boolean;
  clear(): void;
}

/** Anything with an optional `preventDefault`, as passed to cancelable listeners. */
interface Cancelable {
  preventDefault?: () => void;
  defaultPrevented?: boolean;
}

export function createEmitter<M>(onListenerError?: (err: unknown) => void): Emitter<M> {
  const map = new Map<keyof M, Set<(detail: never) => void>>();
  return {
    on(type, fn) {
      let set = map.get(type);
      if (!set) map.set(type, (set = new Set()));
      set.add(fn);
      return () => {
        set.delete(fn);
      };
    },
    emit(type, detail, cancelable) {
      const set = map.get(type);
      const d = detail as Cancelable;
      if (cancelable) {
        d.defaultPrevented = false;
        d.preventDefault = () => {
          d.defaultPrevented = true;
        };
      }
      if (set) {
        for (const fn of [...set]) {
          try {
            (fn as (detail: M[typeof type]) => void)(detail);
          } catch (err) {
            if (onListenerError) onListenerError(err);
          }
        }
      }
      return !d?.defaultPrevented;
    },
    has(type) {
      return !!map.get(type)?.size;
    },
    clear() {
      map.clear();
    },
  };
}
