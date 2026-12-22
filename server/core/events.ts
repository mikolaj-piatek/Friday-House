// In-process event bus. Modules talk to each other only through events
// (or core services). Each module may emit only events declared in its manifest.
import { log } from './log.ts';

export type EventHandler = (payload: unknown) => void | Promise<void>;

export type EventBus = {
  emit(name: string, payload: unknown): Promise<void>;
  on(name: string, handler: EventHandler): void;
};

export function createEventBus(): EventBus {
  const handlers = new Map<string, EventHandler[]>();
  return {
    async emit(name, payload) {
      for (const h of handlers.get(name) ?? []) {
        try {
          await h(payload);
        } catch (err) {
          // A failing listener must not break the emitter.
          log.error('event handler failed', { event: name, error: err instanceof Error ? err.message : String(err) });
        }
      }
    },
    on(name, handler) {
      const list = handlers.get(name) ?? [];
      list.push(handler);
      handlers.set(name, list);
    },
  };
}

// The view of the bus given to one module: checks names against its manifest.
export function scopedEvents(bus: EventBus, moduleId: string, emits: readonly string[], listens: readonly string[]): EventBus {
  return {
    emit(name, payload) {
      if (!emits.includes(name)) throw new Error(`Module ${moduleId} emits undeclared event ${name}`);
      return bus.emit(name, payload);
    },
    on(name, handler) {
      if (!listens.includes(name)) throw new Error(`Module ${moduleId} listens to undeclared event ${name}`);
      bus.on(name, handler);
    },
  };
}
