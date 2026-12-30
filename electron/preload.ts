import { contextBridge, ipcRenderer } from 'electron'

export interface Track {
  id: string
  filename: string
  filepath: string
  title: string
  artist?: string
  album?: string
  artwork?: string
  duration?: number
  loop?: boolean
}

export interface PlaybackState {
  isPlaying: boolean
  currentTrack: Track | null
  position: number
  advancing: boolean
  duration: number
  volume: number
  queue: Track[]
  queueIndex: number
  sleepSeconds: number | null
}

function subscribe<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_: Electron.IpcRendererEvent, value: T) => callback(value)
  ipcRenderer.on(channel, listener)
  return () => { ipcRenderer.removeListener(channel, listener) }
}

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,

  // Audio controls
  audio: {
    getState: (): Promise<PlaybackState> => ipcRenderer.invoke('audio:getState'),
    getPlaylists: () => ipcRenderer.invoke('library:getPlaylists'),
    getSleepSounds: (): Promise<Track[]> => ipcRenderer.invoke('library:getSleepSounds'),
    scanMedia: (): Promise<Track[]> => ipcRenderer.invoke('audio:scanMedia'),
    play: (track?: Track): Promise<void> => ipcRenderer.invoke('audio:play', track),
    pause: (): Promise<void> => ipcRenderer.invoke('audio:pause'),
    resume: (): Promise<void> => ipcRenderer.invoke('audio:resume'),
    togglePlayPause: (): Promise<void> => ipcRenderer.invoke('audio:togglePlayPause'),
    stop: (): Promise<void> => ipcRenderer.invoke('audio:stop'),
    setVolume: (volume: number): Promise<void> => ipcRenderer.invoke('audio:setVolume', volume),
    setQueue: (tracks: Track[], startIndex: number): void => {
      ipcRenderer.invoke('audio:setQueue', tracks, startIndex)
    },
    setSleepTimer: (seconds: number | null): Promise<void> => ipcRenderer.invoke('audio:setSleepTimer', seconds),
    seek: (seconds: number): Promise<void> => ipcRenderer.invoke('audio:seek', seconds),
    next: (): Promise<void> => ipcRenderer.invoke('audio:next'),
    previous: (): Promise<void> => ipcRenderer.invoke('audio:previous'),

    // Event listeners
    onStateChange: (callback: (state: PlaybackState) => void) => {
      const listener = (_: Electron.IpcRendererEvent, state: PlaybackState) => callback(state)
      ipcRenderer.on('audio:stateChange', listener)
      return () => ipcRenderer.removeListener('audio:stateChange', listener)
    },
    onTrackEnded: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('audio:trackEnded', listener)
      return () => ipcRenderer.removeListener('audio:trackEnded', listener)
    },
  },

  // Synced lyrics, for the karaoke screen
  lyrics: {
    get: (filePath: string) => ipcRenderer.invoke('lyrics:get', filePath),
    onChanged: (callback: (filePath: string) => void) => subscribe('lyrics:changed', callback),
  },

  // Alarm controls
  alarm: {
    getAlarms: () => ipcRenderer.invoke('alarm:getAlarms'),
    setAlarm: (id: number, patch: unknown) => ipcRenderer.invoke('alarm:setAlarm', id, patch),
    listSounds: () => ipcRenderer.invoke('alarm:listSounds'),
    snooze: () => ipcRenderer.invoke('alarm:snooze'),
    dismiss: () => ipcRenderer.invoke('alarm:dismiss'),
    onFired: (callback: (alarm: unknown) => void) => subscribe('alarm:fired', callback),
    onDismissed: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('alarm:dismissed', listener)
      return () => ipcRenderer.removeListener('alarm:dismissed', listener)
    },
    onUpdated: (callback: (alarms: unknown) => void) => {
      const listener = (_: Electron.IpcRendererEvent, alarms: unknown) => callback(alarms)
      ipcRenderer.on('alarm:updated', listener)
      return () => ipcRenderer.removeListener('alarm:updated', listener)
    },
  },

  // Theme, mood and device time
  theme: {
    getState: () => ipcRenderer.invoke('theme:getState'),
    set: (id: string) => ipcRenderer.invoke('theme:set', id),
    initialize: (id: string) => ipcRenderer.invoke('theme:initialize', id),
    setChildName: (name: string) => ipcRenderer.invoke('theme:setChildName', name),
    onState: (callback: (state: unknown) => void) => subscribe('theme:state', callback),
  },
  clock: {
    getState: () => ipcRenderer.invoke('clock:getState'),
    onState: (callback: (state: unknown) => void) => subscribe('clock:state', callback),
  },

  // Sleep screen inputs from the hardware side
  display: {
    getDim: () => ipcRenderer.invoke('display:getDim'),
    onDim: (callback: (factor: number) => void) => subscribe('display:dim', callback),
    onButton: (callback: () => void) => subscribe('display:button', callback),
    onKnob: (callback: () => void) => subscribe('display:knob', callback),
    onSleep: (callback: () => void) => subscribe('display:sleep', callback),
  },

  // Persistent settings the main process also needs (alarm volume)
  settings: {
    getDefaultVolume: (): Promise<number> => ipcRenderer.invoke('settings:getDefaultVolume'),
    setDefaultVolume: (volume: number): Promise<number> => ipcRenderer.invoke('settings:setDefaultVolume', volume),
    getIdleSeconds: (): Promise<number | null> => ipcRenderer.invoke('settings:getIdleSeconds'),
    setIdleSeconds: (seconds: number): Promise<number> => ipcRenderer.invoke('settings:setIdleSeconds', seconds),
    onIdleSeconds: (callback: (seconds: number) => void) => subscribe('settings:idleSeconds', callback),
  },

  // WiFi provisioning
  wifi: {
    getStatus: () => ipcRenderer.invoke('wifi:getStatus'),
    scanNetworks: () => ipcRenderer.invoke('wifi:scanNetworks'),
    getConnection: () => ipcRenderer.invoke('wifi:getConnection'),
    switchNetwork: (ssid: string, password: string) => ipcRenderer.invoke('wifi:switchNetwork', ssid, password),
    connect: (ssid: string, password: string) => ipcRenderer.invoke('wifi:connect', ssid, password),
    openPhoneSetup: () => ipcRenderer.invoke('wifi:openPhoneSetup'),
    closePhoneSetup: () => ipcRenderer.invoke('wifi:closePhoneSetup'),
    onConnected: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('wifi:connected', listener)
      return () => ipcRenderer.removeListener('wifi:connected', listener)
    },
  },

  // Device identity / OOBE
  device: {
    getBattery: () => ipcRenderer.invoke('device:getBattery'),
    onBattery: (callback: (status: unknown) => void) => {
      const listener = (_: unknown, status: unknown) => callback(status)
      ipcRenderer.on('battery:update', listener)
      return () => ipcRenderer.removeListener('battery:update', listener)
    },
    getHostname: () => ipcRenderer.invoke('device:getHostname'),
    isOnboarded: () => ipcRenderer.invoke('device:isOnboarded'),
    validateHostname: (name: string) => ipcRenderer.invoke('device:validateHostname', name),
    setHostname: (name: string) => ipcRenderer.invoke('device:setHostname', name),
    powerOff: () => ipcRenderer.invoke('device:powerOff'),
    restart: () => ipcRenderer.invoke('device:restart'),
    onPower: (callback: (event: string) => void) => {
      const listener = (_: unknown, event: string) => callback(event)
      ipcRenderer.on('power:event', listener)
      return () => ipcRenderer.removeListener('power:event', listener)
    },
  },

  // Sync controls
  sync: {
    getDevice: () => ipcRenderer.invoke('sync:getDevice'),
    getDiff: () => ipcRenderer.invoke('sync:getDiff'),
    startSync: (deleteOrphans: string[]) => ipcRenderer.invoke('sync:startSync', deleteOrphans),
    eject: () => ipcRenderer.invoke('sync:eject'),
    onEvent: (callback: (event: string, payload: unknown) => void) => {
      const listener = (_: Electron.IpcRendererEvent, data: { event: string; payload: unknown }) => {
        callback(data.event, data.payload)
      }
      ipcRenderer.on('sync:event', listener)
      return () => ipcRenderer.removeListener('sync:event', listener)
    },
  },
})
