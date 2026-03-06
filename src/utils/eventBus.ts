type Listener = () => void;

class TypedEventBus {
  private _listeners = new Map<string, Set<Listener>>();

  on(event: string, listener: Listener): () => void {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event)!.add(listener);
    return () => {
      this._listeners.get(event)?.delete(listener);
    };
  }

  emit(event: string): void {
    this._listeners.get(event)?.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.error(`[EventBus] listener error for "${event}":`, err);
      }
    });
  }

  clear(event?: string): void {
    if (event) {
      this._listeners.delete(event);
    } else {
      this._listeners.clear();
    }
  }
}

export const AppEventBus = new TypedEventBus();

export const Events = {
  WORK_ORDERS_CHANGED: 'workorders:changed',
} as const;
