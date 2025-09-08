/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import { css, html, LitElement } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';

import { throttle } from '../utils/throttle';

import './PromptController';
import './PlayPauseButton';
import './AudioVisualizer';
import './HelpDialog';
import type { PlaybackState, Prompt } from '../types';
import { MidiDispatcher } from '../utils/MidiDispatcher';

interface PresetPromptData {
  text: string;
  cc: number;
}
type Presets = Record<string, PresetPromptData[]>;

/** The grid of prompt inputs. */
@customElement('prompt-dj-midi')
export class PromptDjMidi extends LitElement {
  // FIX: The class must extend LitElement to be a custom element.
  static override styles = css`
    :host {
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      box-sizing: border-box;
      position: relative;
    }
    #background {
      will-change: background-image;
      position: absolute;
      height: 100%;
      width: 100%;
      z-index: -1;
      background: #111;
    }
    #grid {
      width: 80vmin;
      height: 80vmin;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 2.5vmin;
      margin-top: 8vmin;
    }
    audio-visualizer {
      height: 12vmin;
      width: 80vmin;
      margin: 2vmin 0;
    }
    prompt-controller {
      width: 100%;
    }
    #bottom-controls {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1.5vmin;
    }
    #volume-slider {
      width: 15vmin;
    }
    play-pause-button {
      position: relative;
      width: 15vmin;
    }
    #left-controls {
      position: absolute;
      top: 10px;
      left: 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: flex-start;
    }
    #midi-controls {
      display: flex;
      gap: 5px;
      align-items: center;
    }
    #dj-shuffle-controls {
      display: flex;
      flex-direction: column;
      gap: 5px;
      align-items: flex-start;
    }
    #presets-container {
      position: absolute;
      top: 10px;
      right: 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: flex-end;
    }
    #presets {
      display: flex;
      flex-direction: column;
      gap: 5px;
      align-items: stretch;
      background: #0002;
      padding: 8px;
      border-radius: 4px;
      border: 1px solid #fff5;
    }
    button {
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      color: #fff;
      background: #0002;
      -webkit-font-smoothing: antialiased;
      border: 1.5px solid #fff;
      border-radius: 4px;
      user-select: none;
      padding: 3px 6px;
      &.active {
        background-color: #fff;
        color: #000;
      }
    }
    select {
      font: inherit;
      padding: 5px;
      background: #fff;
      color: #000;
      border-radius: 4px;
      border: none;
      outline: none;
      cursor: pointer;
    }
    #help-button-container {
      position: absolute;
      bottom: 10px;
      right: 10px;
      z-index: 5;
    }
    #help-button {
      font-weight: bold;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      font-size: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      line-height: 1;
      transition: background-color 0.2s, color 0.2s;
    }
    #help-button:hover {
      background: #fff;
      color: #000;
    }
  `;

  private prompts: Map<string, Prompt>;
  private midiDispatcher: MidiDispatcher;

  @property({ type: Boolean }) private showMidi = false;
  @property({ type: Object }) public audioFrequencyData: Uint8Array | null = null;
  @property({ type: Number }) public audioLevel = 0;
  @property({ type: String }) public playbackState: PlaybackState = 'stopped';
  @state() private midiInputIds: string[] = [];
  @state() private activeMidiInputId: string | null = null;
  @state() private presets: Presets = {};
  @state() private isDjShuffleMode = false;
  @state() private selectedDjMood = 'Full Mix';
  @state() private showHelp = false;

  private djShuffleInterval: number | null = null;
  private isDjShuffleUpdating = false;

  private readonly PRESETS_STORAGE_KEY = 'prompt-dj-presets';
  private readonly djMoods = {
    'Full Mix': 'all',
    'Uplifting': 'uplifting',
    'Psychedelic': 'psytrance',
    'Goa Journey': 'goa',
    'Dark & Industrial': 'dark',
  };


  @property({ type: Object })
  private filteredPrompts = new Set<string>();

  constructor(
    initialPrompts: Map<string, Prompt>,
  ) {
    super();
    this.prompts = initialPrompts;
    this.midiDispatcher = new MidiDispatcher();
  }

  override connectedCallback() {
    super.connectedCallback();
    this.loadPresetsFromStorage();
  }

  private loadPresetsFromStorage() {
    const storedPresets = localStorage.getItem(this.PRESETS_STORAGE_KEY);
    if (storedPresets) {
      try {
        this.presets = JSON.parse(storedPresets);
      } catch (e) {
        console.error('Failed to parse presets from localStorage', e);
        this.presets = {};
      }
    }
  }

  private savePresetsToStorage() {
    localStorage.setItem(this.PRESETS_STORAGE_KEY, JSON.stringify(this.presets));
  }

  private handleSavePreset() {
    const name = prompt('Enter a name for your preset:');
    if (!name || name.trim() === '') return;

    const presetPrompts: PresetPromptData[] = Array.from(this.prompts.values()).map(p => ({
      text: p.text,
      cc: p.cc,
    }));

    this.presets = { ...this.presets, [name.trim()]: presetPrompts };
    this.savePresetsToStorage();
  }

  private handleLoadPreset() {
    const selectElement = this.shadowRoot?.querySelector('#presets-select') as HTMLSelectElement;
    if (!selectElement) return;
    const name = selectElement.value;

    if (!name || !this.presets[name]) return;
    this.stopDjShuffle();

    const presetPrompts = this.presets[name];
    const newPrompts = new Map<string, Prompt>();
    const originalPrompts = Array.from(this.prompts.values());

    for (let i = 0; i < originalPrompts.length; i++) {
        const oldPrompt = originalPrompts[i];
        const presetData = presetPrompts[i];

        if (oldPrompt && presetData) {
            newPrompts.set(oldPrompt.promptId, {
                ...oldPrompt,
                text: presetData.text,
                cc: presetData.cc,
                weight: oldPrompt.weight, // Keep current weight
            });
        } else if (oldPrompt) {
            newPrompts.set(oldPrompt.promptId, oldPrompt);
        }
    }

    this.prompts = newPrompts;
    this.dispatchEvent(new CustomEvent('prompts-changed', { detail: this.prompts }));
    this.requestUpdate();
  }

  private handleDeletePreset() {
    const selectElement = this.shadowRoot?.querySelector('#presets-select') as HTMLSelectElement;
    if (!selectElement) return;
    const name = selectElement.value;

    if (!name || !this.presets[name]) return;

    if (confirm(`Are you sure you want to delete the preset "${name}"?`)) {
      const { [name]: removed, ...remainingPresets } = this.presets;
      this.presets = remainingPresets;
      this.savePresetsToStorage();
    }
  }


  private handlePromptChanged(e: CustomEvent<Prompt>) {
    if (this.isDjShuffleMode && !this.isDjShuffleUpdating) {
      this.stopDjShuffle();
    }

    const { promptId, text, weight, cc } = e.detail;
    const prompt = this.prompts.get(promptId);

    if (!prompt) {
      console.error('prompt not found', promptId);
      return;
    }

    prompt.text = text;
    prompt.weight = weight;
    prompt.cc = cc;

    const newPrompts = new Map(this.prompts);
    newPrompts.set(promptId, prompt);

    this.prompts = newPrompts;
    this.requestUpdate();

    this.dispatchEvent(
      new CustomEvent('prompts-changed', { detail: this.prompts }),
    );
  }

  /** Generates radial gradients for each prompt based on weight and color. */
  private readonly makeBackground = throttle(
    () => {
      const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);

      const MAX_WEIGHT = 0.5;
      const MAX_ALPHA = 0.6;

      const bg: string[] = [];

      [...this.prompts.values()].forEach((p, i) => {
        const alphaPct = clamp01(p.weight / MAX_WEIGHT) * MAX_ALPHA;
        const alpha = Math.round(alphaPct * 0xff)
          .toString(16)
          .padStart(2, '0');

        const stop = p.weight / 2;
        const x = (i % 4) / 3;
        const y = Math.floor(i / 4) / 3;
        const s = `radial-gradient(circle at ${x * 100}% ${y * 100}%, ${p.color}${alpha} 0px, ${p.color}00 ${stop * 100}%)`;

        bg.push(s);
      });

      return bg.join(', ');
    },
    30, // don't re-render more than once every XXms
  );

  private toggleShowMidi() {
    return this.setShowMidi(!this.showMidi);
  }

  public async setShowMidi(show: boolean) {
    this.showMidi = show;
    if (!this.showMidi) return;
    try {
      const inputIds = await this.midiDispatcher.getMidiAccess();
      this.midiInputIds = inputIds;
      this.activeMidiInputId = this.midiDispatcher.activeMidiInputId;
    } catch (e: any) {
      this.showMidi = false;
      this.dispatchEvent(new CustomEvent('error', {detail: e.message}));
    }
  }

  private handleMidiInputChange(event: Event) {
    const selectElement = event.target as HTMLSelectElement;
    const newMidiId = selectElement.value;
    this.activeMidiInputId = newMidiId;
    this.midiDispatcher.activeMidiInputId = newMidiId;
  }

  private handleVolumeChange(e: InputEvent) {
    const volume = (e.target as HTMLInputElement).valueAsNumber;
    this.dispatchEvent(new CustomEvent('volume-changed', { detail: volume }));
  }

  private playPause() {
    this.dispatchEvent(new CustomEvent('play-pause'));
  }

  public addFilteredPrompt(prompt: string) {
    this.filteredPrompts = new Set([...this.filteredPrompts, prompt]);
  }

  private handleDjMoodChange(e: Event) {
    const select = e.target as HTMLSelectElement;
    this.selectedDjMood = select.value;

    if (this.isDjShuffleMode) {
      this.stopDjShuffle();
      this.startDjShuffle();
    }
  }

  private toggleDjShuffleMode() {
    this.isDjShuffleMode = !this.isDjShuffleMode;
    if (this.isDjShuffleMode) {
      this.startDjShuffle();
    } else {
      this.stopDjShuffle();
    }
  }

  private startDjShuffle() {
    if (this.djShuffleInterval) clearInterval(this.djShuffleInterval);
    this.performDjShuffleAction(); // Start immediately
    this.djShuffleInterval = window.setInterval(() => this.performDjShuffleAction(), 12000);
  }

  private stopDjShuffle() {
    this.isDjShuffleMode = false;
    if (this.djShuffleInterval) {
      clearInterval(this.djShuffleInterval);
      this.djShuffleInterval = null;
    }
  }

  private performDjShuffleAction() {
    const moodTag = this.djMoods[this.selectedDjMood as keyof typeof this.djMoods];
    const moodPrompts = Array.from(this.prompts.values()).filter(p =>
      moodTag === 'all' || p.moods.includes(moodTag)
    );

    if (moodPrompts.length === 0) return;

    const activePrompts = moodPrompts.filter(p => p.weight > 0.1);
    const inactivePrompts = moodPrompts.filter(p => p.weight <= 0.1);

    const targetWeights = new Map<string, number>();
    this.prompts.forEach(p => targetWeights.set(p.promptId, p.weight > 0.1 ? 1.0 : 0.0));

    const possibleActions: string[] = [];
    if (inactivePrompts.length > 0 && activePrompts.length < 4) possibleActions.push('add');
    if (activePrompts.length > 2) possibleActions.push('remove');
    if (activePrompts.length > 0 && inactivePrompts.length > 0) possibleActions.push('swap');

    let action = possibleActions[Math.floor(Math.random() * possibleActions.length)];

    // If no prompts are active, force an 'add'
    if (activePrompts.length === 0 && inactivePrompts.length > 0) {
      action = 'add';
    }

    switch (action) {
      case 'add': {
        const promptToAdd = inactivePrompts[Math.floor(Math.random() * inactivePrompts.length)];
        targetWeights.set(promptToAdd.promptId, 1.0);
        break;
      }
      case 'remove': {
        const promptToRemove = activePrompts[Math.floor(Math.random() * activePrompts.length)];
        targetWeights.set(promptToRemove.promptId, 0.0);
        break;
      }
      case 'swap': {
        const promptToRemove = activePrompts[Math.floor(Math.random() * activePrompts.length)];
        const promptToAdd = inactivePrompts[Math.floor(Math.random() * inactivePrompts.length)];
        if (promptToRemove && promptToAdd) {
            targetWeights.set(promptToRemove.promptId, 0.0);
            targetWeights.set(promptToAdd.promptId, 1.0);
        }
        break;
      }
      default:
        // Fallback to a full shuffle if logic gets stuck
        const numToSelect = Math.floor(Math.random() * 2) + 2; // 2 to 3 prompts
        const shuffled = moodPrompts.sort(() => 0.5 - Math.random());
        const selectedPrompts = shuffled.slice(0, numToSelect);
        const selectedIds = new Set(selectedPrompts.map(p => p.promptId));
        moodPrompts.forEach(p => targetWeights.set(p.promptId, selectedIds.has(p.promptId) ? 1.0 : 0.0));
    }

    this.animateToNewWeights(targetWeights);
  }

  private animateToNewWeights(targetWeights: Map<string, number>) {
    const duration = 6000;
    const startWeights = new Map<string, number>();
    this.prompts.forEach(p => startWeights.set(p.promptId, p.weight));
    let startTime: number | null = null;

    const animationStep = (timestamp: number) => {
      this.isDjShuffleUpdating = true;
      if (!startTime) startTime = timestamp;
      const elapsed = timestamp - startTime;
      const progress = Math.min(elapsed / duration, 1);

      const newPrompts = new Map(this.prompts);
      let changed = false;

      for (const [promptId, targetWeight] of targetWeights.entries()) {
        const startWeight = startWeights.get(promptId) ?? 0;
        const currentPrompt = newPrompts.get(promptId);
        if (currentPrompt) {
          const newWeight = startWeight + (targetWeight - startWeight) * progress;
          if (currentPrompt.weight !== newWeight) {
            currentPrompt.weight = newWeight;
            changed = true;
          }
        }
      }

      if (changed) {
        this.prompts = newPrompts;
        this.dispatchEvent(new CustomEvent('prompts-changed', { detail: this.prompts }));
        this.requestUpdate();
      }

      if (progress < 1) {
        requestAnimationFrame(animationStep);
      } else {
        this.isDjShuffleUpdating = false;
      }
    };
    requestAnimationFrame(animationStep);
  }

  override render() {
    const bg = styleMap({
      backgroundImage: this.makeBackground(),
    });
    return html`<div id="background" style=${bg}></div>
      <div id="left-controls">
        <div id="midi-controls">
          <button
            @click=${this.toggleShowMidi}
            class=${this.showMidi ? 'active' : ''}
            >MIDI</button>
          <select
            @change=${this.handleMidiInputChange}
            .value=${this.activeMidiInputId || ''}
            style=${this.showMidi ? '' : 'visibility: hidden'}>
            ${this.midiInputIds.length > 0
              ? this.midiInputIds.map(
                  (id) =>
                    html`<option value=${id}>
                            ${this.midiDispatcher.getDeviceName(id)}
                          </option>`,
                )
              : html`<option value="">No devices found</option>`}
          </select>
        </div>
        <div id="dj-shuffle-controls">
            <button
            @click=${this.toggleDjShuffleMode}
            class=${this.isDjShuffleMode ? 'active' : ''}
            title="Enable DJ Random Shuffle"
            >DJ Random Shuffle</button>
            <select
              @change=${this.handleDjMoodChange}
              .value=${this.selectedDjMood}
              style=${this.isDjShuffleMode ? '' : 'visibility: hidden'}>
              ${Object.keys(this.djMoods).map(mood =>
                  html`<option value=${mood}>${mood}</option>`
              )}
            </select>
        </div>
      </div>
      <div id="presets-container">
        <div id="presets">
          <select id="presets-select">
            <option value="">Load Preset...</option>
            ${Object.keys(this.presets).map(
              (name) => html`<option value=${name}>${name}</option>`
            )}
          </select>
          <button @click=${this.handleLoadPreset} title="Load selected preset">Load</button>
          <button @click=${this.handleSavePreset} title="Save current prompts as a preset">Save</button>
          <button @click=${this.handleDeletePreset} title="Delete selected preset">Delete</button>
        </div>
      </div>
      <div id="grid">${this.renderPrompts()}</div>
      <audio-visualizer .frequencyData=${this.audioFrequencyData} .prompts=${this.prompts} .audioLevel=${this.audioLevel}></audio-visualizer>
      <div id="bottom-controls">
        <play-pause-button .playbackState=${this.playbackState} @click=${this.playPause}></play-pause-button>
        <input id="volume-slider" type="range" min=0 max=1 step=0.01 value=1 @input=${this.handleVolumeChange}>
      </div>
      <div id="help-button-container">
          <button id="help-button" @click=${() => this.showHelp = true} title="Help">?</button>
      </div>
      <help-dialog ?showing=${this.showHelp} @close=${() => this.showHelp = false}></help-dialog>`;
  }

  private renderPrompts() {
    return [...this.prompts.values()].map((prompt) => {
      return html`<prompt-controller
        promptId=${prompt.promptId}
        ?filtered=${this.filteredPrompts.has(prompt.text)}
        cc=${prompt.cc}
        text=${prompt.text}
        weight=${prompt.weight}
        color=${prompt.color}
        .moods=${prompt.moods}
        .midiDispatcher=${this.midiDispatcher}
        audioLevel=${this.audioLevel}
        .showCC=${this.showMidi}
        @prompt-changed=${this.handlePromptChanged}>
      </prompt-controller>`;
    });
  }
}
