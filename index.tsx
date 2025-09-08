/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import type { PlaybackState, Prompt, LiveMusicFilteredPrompt } from './types';
import { PromptDjMidi } from './components/PromptDjMidi';
import { ToastMessage } from './components/ToastMessage';
import { LiveMusicHelper } from './utils/LiveMusicHelper';
import { AudioAnalyser } from './utils/AudioAnalyser';

function main() {
  const initialPrompts = buildInitialPrompts();

  const pdjMidi = new PromptDjMidi(initialPrompts);
  document.body.appendChild(pdjMidi);

  const toastMessage = new ToastMessage();
  document.body.appendChild(toastMessage);

  const liveMusicHelper = new LiveMusicHelper();
  const audioAnalyser = new AudioAnalyser(liveMusicHelper.audioContext);
  liveMusicHelper.extraDestination = audioAnalyser.node;

  liveMusicHelper.addEventListener('playback-state-changed', (e: Event) => {
    const customEvent = e as CustomEvent<PlaybackState>;
    pdjMidi.playbackState = customEvent.detail;
  });

  liveMusicHelper.addEventListener('filtered-prompt', (e: Event) => {
    const customEvent = e as CustomEvent<LiveMusicFilteredPrompt>;
    pdjMidi.addFilteredPrompt(customEvent.detail.text!);
  });

  audioAnalyser.addEventListener('audio-level-changed', (e: Event) => {
    const customEvent = e as CustomEvent<number>;
    pdjMidi.audioLevel = customEvent.detail;
  });

  audioAnalyser.addEventListener('frequency-data-updated', (e: Event) => {
    const customEvent = e as CustomEvent<Uint8Array>;
    pdjMidi.audioFrequencyData = customEvent.detail;
  });

  pdjMidi.addEventListener('prompts-changed', ((e: Event) => {
    const customEvent = e as CustomEvent<Map<string, Prompt>>;
    liveMusicHelper.setWeightedPrompts(customEvent.detail);
  }) as EventListener);

  pdjMidi.addEventListener('play-pause', () => {
    if (pdjMidi.playbackState === 'playing') {
      audioAnalyser.stop();
    } else {
      audioAnalyser.start();
    }
    liveMusicHelper.playPause();
  });

  pdjMidi.addEventListener('volume-changed', (e: Event) => {
    const customEvent = e as CustomEvent<number>;
    liveMusicHelper.setVolume(customEvent.detail);
  });

  const errorToast = ((e: Event) => {
    const customEvent = e as CustomEvent<string>;
    const error = customEvent.detail;
    toastMessage.show(error);
  });

  liveMusicHelper.addEventListener('error', errorToast);
  pdjMidi.addEventListener('error', errorToast);
}

function buildInitialPrompts() {
  // Pick 3 random prompts to start at weight = 1
  const startOn = [...DEFAULT_PROMPTS]
    .sort(() => Math.random() - 0.5)
    .slice(0, 3);

  const prompts = new Map<string, Prompt>();

  for (let i = 0; i < DEFAULT_PROMPTS.length; i++) {
    const promptId = `prompt-${i}`;
    const prompt = DEFAULT_PROMPTS[i];
    const { text, color, moods } = prompt;
    prompts.set(promptId, {
      promptId,
      text,
      weight: startOn.includes(prompt) ? 1 : 0,
      cc: i,
      color,
      moods,
    });
  }

  return prompts;
}

const DEFAULT_PROMPTS = [
  // Uplifting/Classic Trance
  { color: '#9900ff', text: 'Uplifting Trance melodies', moods: ['uplifting'] },
  { color: '#5200ff', text: 'Driving Trance basslines', moods: ['uplifting', 'base'] },
  { color: '#ff25f6', text: 'Euphoric synth pads', moods: ['uplifting'] },
  { color: '#2af6de', text: 'Trance gate effects', moods: ['uplifting', 'fx'] },

  // Psytrance
  { color: '#d8ff3e', text: 'Rolling psytrance bass', moods: ['psytrance', 'base'] },
  { color: '#3dffab', text: 'Acidic 303 synth lines', moods: ['psytrance', 'goa'] },
  { color: '#ffdd28', text: 'Tribal percussion loops', moods: ['psytrance', 'goa', 'base'] },
  { color: '#ff25f6', text: 'Psychedelic sci-fi FX', moods: ['psytrance', 'goa', 'dark', 'fx'] },

  // Goa Trance
  { color: '#9900ff', text: 'Goa trance arpeggios', moods: ['goa'] },
  { color: '#5200ff', text: 'Spiritual mantra samples', moods: ['goa'] },
  { color: '#d9b2ff', text: 'Twisted acid sounds', moods: ['goa', 'psytrance'] },
  { color: '#2af6de', text: 'Alien soundscapes', moods: ['goa', 'dark'] },

  // Dark Psy Trance
  { color: '#d8ff3e', text: 'Dark psy basslines', moods: ['dark', 'base'] },
  { color: '#3dffab', text: 'Aggressive synth stabs', moods: ['dark'] },
  { color: '#5200ff', text: 'Sinister atmospheres', moods: ['dark'] },
  { color: '#d9b2ff', text: 'Industrial percussion', moods: ['dark', 'base'] },
];

main();
