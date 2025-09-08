/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import type { PlaybackState, Prompt, LiveMusicFilteredPrompt } from '../types';
import type { AudioChunk, LiveMusicServerMessage } from '@google/genai';
import { decode, decodeAudioData } from './audio';
import { throttle } from './throttle';

export class LiveMusicHelper extends EventTarget {
  private ws: WebSocket | null = null;
  private connectionPromise: Promise<void> | null = null;

  private nextStartTime = 0;
  private bufferTime = 2;

  public readonly audioContext: AudioContext;
  public extraDestination: AudioNode | null = null;

  private outputNode: GainNode;
  private playbackState: PlaybackState = 'stopped';
  private volume = 1;

  private prompts: Map<string, Prompt>;
  private filteredPrompts = new Set<string>();

  constructor() {
    super();
    this.prompts = new Map();
    this.audioContext = new AudioContext({ sampleRate: 48000 });
    this.outputNode = this.audioContext.createGain();
  }

  private connect(): Promise<void> {
    // If a connection attempt is already in progress, return its promise.
    if (this.connectionPromise) {
      return this.connectionPromise;
    }

    // Start a new connection attempt.
    this.connectionPromise = new Promise<void>((resolve, reject) => {
        const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
        const wsUrl = `${protocol}://${window.location.host}/api/music`;

        try {
            console.log(`Connecting to WebSocket proxy at ${wsUrl}`);
            this.ws = new WebSocket(wsUrl);
        } catch (e: any) {
            console.error('Failed to construct WebSocket:', e);
            const errorMessage = `Failed to create a WebSocket connection. If you are on a secure page (https), your server must also support secure WebSockets (wss). Please check your server and proxy configuration. Error: ${e.message}`;
            this.dispatchEvent(new CustomEvent('error', { detail: errorMessage }));
            reject(e);
            return;
        }

        this.ws.onopen = () => {
            console.log('WebSocket connection established.');
            resolve();
        };

        this.ws.onmessage = async (event) => {
          try {
            const message = JSON.parse(event.data);
            switch (message.type) {
              case 'google-message':
                const serverMessage = message.payload as LiveMusicServerMessage;
                if (serverMessage.filteredPrompt?.text) {
                  this.filteredPrompts = new Set([...this.filteredPrompts, serverMessage.filteredPrompt.text]);
                  this.dispatchEvent(new CustomEvent<LiveMusicFilteredPrompt>('filtered-prompt', { detail: serverMessage.filteredPrompt }));
                }
                if (serverMessage.serverContent?.audioChunks) {
                  await this.processAudioChunks(serverMessage.serverContent.audioChunks);
                }
                break;
              case 'google-error':
              case 'google-close':
              case 'error':
                  this.stop();
                  this.dispatchEvent(new CustomEvent('error', { detail: message.payload }));
                  break;
            }
          } catch(e) {
            console.error('Error parsing message from server', e);
          }
        };

        this.ws.onerror = (error) => {
            console.error('WebSocket Error:', error);
            const errorMessage = 'Could not connect to the music server. The server might be down or there could be a network issue.';
            this.dispatchEvent(new CustomEvent('error', { detail: errorMessage }));
            reject(new Error(errorMessage));
        };

        this.ws.onclose = () => {
            console.log('WebSocket connection closed.');
            if (this.playbackState !== 'stopped') {
                this.setPlaybackState('stopped');
            }
            this.ws = null;
            this.connectionPromise = null;
        };
    });
    
    // This catch block ensures that if the promise rejects for any reason,
    // the connectionPromise is reset, allowing for future retries.
    this.connectionPromise.catch(() => {
        this.connectionPromise = null;
    });

    return this.connectionPromise;
  }


  private setPlaybackState(state: PlaybackState) {
    this.playbackState = state;
    this.dispatchEvent(new CustomEvent('playback-state-changed', { detail: state }));
  }

  private async processAudioChunks(audioChunks: AudioChunk[]) {
    if (this.playbackState === 'paused' || this.playbackState === 'stopped') return;
    const audioBuffer = await decodeAudioData(
      decode(audioChunks[0].data!),
      this.audioContext,
      48000,
      2,
    );
    const source = this.audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.outputNode);
    if (this.nextStartTime === 0) {
      this.nextStartTime = this.audioContext.currentTime + this.bufferTime;
      setTimeout(() => {
        if (this.playbackState === 'loading') {
          this.setPlaybackState('playing');
        }
      }, this.bufferTime * 1000);
    }
    if (this.nextStartTime < this.audioContext.currentTime) {
      this.setPlaybackState('loading');
      this.nextStartTime = 0;
      return;
    }
    source.start(this.nextStartTime);
    this.nextStartTime += audioBuffer.duration;
  }

  public get activePrompts() {
    return Array.from(this.prompts.values())
      .filter((p) => {
        return !this.filteredPrompts.has(p.text) && p.weight !== 0;
      })
  }

  private sendMessage(type: string, payload: any) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    } else {
      console.error('WebSocket is not open. Cannot send message.');
    }
  }

  public readonly setWeightedPrompts = throttle(async (prompts: Map<string, Prompt>) => {
    this.prompts = prompts;

    if (this.activePrompts.length === 0) {
      this.dispatchEvent(new CustomEvent('error', { detail: 'There needs to be one active prompt to play.' }));
      this.pause();
      return;
    }
    
    try {
      if (!this.ws) {
          await this.connect();
      }
      this.sendMessage('setWeightedPrompts', { weightedPrompts: this.activePrompts });
    } catch (e: any) {
      console.error('Failed to set weighted prompts:', e);
      // connect() will dispatch a more specific error, so we just pause here.
      this.pause();
    }
  }, 200);
  
  public setVolume(level: number) {
    this.volume = Math.max(0, Math.min(1, level)); // Clamp between 0 and 1
    this.outputNode.gain.linearRampToValueAtTime(this.volume, this.audioContext.currentTime + 0.05);
  }

  public async play() {
    try {
      if (!this.ws) {
        await this.connect();
      }
    
      this.setPlaybackState('loading');
      await this.setWeightedPrompts(this.prompts);
      
      // If setting prompts failed, the state might be paused/stopped.
      if (this.playbackState === 'loading') {
        this.audioContext.resume();
        this.sendMessage('play', {});
        this.outputNode.connect(this.audioContext.destination);
        if (this.extraDestination) this.outputNode.connect(this.extraDestination);
        this.outputNode.gain.setValueAtTime(this.volume, this.audioContext.currentTime);
      }
    } catch (e) {
      console.error('Failed to initiate playback:', e);
      if (this.playbackState === 'loading') {
        this.setPlaybackState('stopped');
      }
      // connect() already dispatched an error, so no need to do it again.
    }
  }

  public pause() {
    if (this.playbackState === 'stopped' || this.playbackState === 'paused') return;
    if (this.ws) this.sendMessage('pause', {});
    this.setPlaybackState('paused');
    this.nextStartTime = 0;
  }

  public stop() {
    if (this.ws) {
        this.sendMessage('stop', {});
    }
    this.setPlaybackState('stopped');
    this.outputNode.gain.cancelScheduledValues(this.audioContext.currentTime);
    this.nextStartTime = 0;
  }

  public async playPause() {
    switch (this.playbackState) {
      case 'playing':
        return this.pause();
      case 'paused':
      case 'stopped':
        return this.play();
      case 'loading':
        return this.stop();
    }
  }

}