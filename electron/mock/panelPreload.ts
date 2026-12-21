import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('emulator', {
  ready: () => ipcRenderer.send('emu:ready'),
  do: (action: string, value?: unknown) => ipcRenderer.send('emu:do', action, value),
  key: (name: string, repeat: boolean) => ipcRenderer.send('emu:key', name, repeat),
  audioEvent: (event: unknown) => ipcRenderer.send('emu:audio-event', event),
  onState: (cb: (state: unknown) => void) => { ipcRenderer.on('emu:state', (_, s) => cb(s)) },
  onAudio: (cb: (command: unknown) => void) => { ipcRenderer.on('emu:audio', (_, c) => cb(c)) },
})
