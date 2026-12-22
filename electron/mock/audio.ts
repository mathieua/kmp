import * as fs from 'fs'
import { AudioService, Track } from '../services/audio'

export type AudioCommand =
  | { cmd: 'load'; id: number; path: string; startAt: number; loop: boolean; volume: number; data?: Buffer }
  | { cmd: 'pause' | 'resume' | 'stop' }
  | { cmd: 'volume'; volume: number }

export type AudioEvent = { type: 'ended' | 'error'; id: number } | { type: 'duration'; id: number; seconds: number }

/**
 * Plays through the control panel's <audio> element instead of ffplay, so the
 * laptop needs nothing installed. Queue, volume and state logic are the real
 * AudioService's; only the output is replaced.
 */
export class MockAudioService extends AudioService {
  private loaded = false
  private outputId = 0
  /** Set once the control panel is up; without one, playback is silent. */
  output: (command: AudioCommand) => void = () => {}

  protected hasPlayer(): boolean {
    return this.loaded
  }

  protected async launch(_seq: number, startAt = 0): Promise<void> {
    const track = this.state.currentTrack!
    this.loaded = true
    this.output({
      cmd: 'load', id: ++this.outputId, path: track.filepath, startAt, loop: !!track.loop,
      volume: this.outputVolume(),
      // An <audio> element pauses for a moment between rounds; decoded samples don't.
      data: track.loop ? fs.readFileSync(track.filepath) : undefined,
    })
    this.state.isPlaying = true
    this.emit('stateChange', this.getState())
    this.startPositionTracking()
  }

  async pause(): Promise<void> {
    if (!this.loaded || !this.state.isPlaying) return
    this.output({ cmd: 'pause' })
    this.state.isPlaying = false
    this.stopPositionTracking()
    this.emit('stateChange', this.getState())
  }

  async resume(): Promise<void> {
    if (!this.loaded || this.state.isPlaying) return
    this.output({ cmd: 'resume' })
    this.state.isPlaying = true
    this.startPositionTracking()
    this.emit('stateChange', this.getState())
  }

  protected async killPlayer(): Promise<void> {
    this.stopPositionTracking()
    if (!this.loaded) return
    this.loaded = false
    this.output({ cmd: 'stop' })
  }

  protected setAlsaVolume(volume: number): void {
    // Also called by nothing before the constructor finishes setting fields.
    this.output?.({ cmd: 'volume', volume })
  }

  onOutputEvent(event: AudioEvent): void {
    if (event.id !== this.outputId || !this.loaded) return
    if (event.type === 'duration') {
      this.state.duration = event.seconds
      this.emit('stateChange', this.getState())
      return
    }
    this.loaded = false
    this.stopPositionTracking()
    this.state.isPlaying = false
    this.state.position = 0
    this.emit('stateChange', this.getState())
    if (event.type === 'ended') {
      this.emit('trackEnded')
      void this.playNext()
    }
  }

  /** Puts the player in a fixed state for screenshots. */
  freeze(track: Track | null, position = 0, volume = 60): void {
    this.stopPositionTracking()
    this.loaded = track !== null
    this.state = {
      ...this.state, currentTrack: track, isPlaying: track !== null, isMuted: false,
      position, duration: track?.duration ?? 0, volume,
    }
    this.emit('stateChange', this.getState())
  }
}
