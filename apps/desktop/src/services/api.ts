import type { ApiMethod, AppEvent, Bridge } from '../../electron/contract';

declare global {
  interface Window {
    pokervisionIpc: {
      invoke(method: string, args: unknown[]): Promise<unknown>;
      on(event: AppEvent, listener: () => void): () => void;
    };
  }
}

/** Electron wraps errors in its own text; only the message itself is worth showing. */
const clean = (error: unknown) =>
  new Error(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '') : String(error));

export const api = new Proxy({} as Bridge, {
  get: (_, name: string) => {
    if (name === 'on') return window.pokervisionIpc.on;
    return (...args: unknown[]) =>
      window.pokervisionIpc.invoke(name as ApiMethod, args).catch((error: unknown) => {
        throw clean(error);
      });
  },
});
