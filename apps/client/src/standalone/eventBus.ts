type EventListenerFn = (payload?: any) => void;

class StandaloneEventBus {
  private listeners = new Map<string, Set<EventListenerFn>>();

  on(event: string, listener: EventListenerFn): void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
  }

  off(event: string, listener: EventListenerFn): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(listener);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit(event: string, payload?: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of Array.from(set)) {
      try {
        listener(payload);
      } catch {
        // Isolate subscriber errors
      }
    }
  }
}

export const standaloneEventBus = new StandaloneEventBus();
