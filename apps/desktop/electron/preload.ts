import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('pokervisionIpc', {
  invoke: (method: string, args: unknown[]) => ipcRenderer.invoke('api', method, args),
  on: (event: 'status' | 'data', listener: () => void) => {
    if (event !== 'status' && event !== 'data') throw new Error('Unknown event');
    const handler = () => listener();
    ipcRenderer.on(event, handler);
    return () => ipcRenderer.removeListener(event, handler);
  },
});
