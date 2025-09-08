/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import { css, html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';

@customElement('help-dialog')
export class HelpDialog extends LitElement {
  // FIX: The class must extend LitElement to be a custom element.
  static override styles = css`
    :host {
      --dialog-background: rgba(30, 30, 30, 0.95);
      --text-color: #eee;
      --heading-color: #fff;
      --border-color: #555;
    }
    .scrim {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: rgba(0, 0, 0, 0.5);
      z-index: 100;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0;
      visibility: hidden;
      transition: opacity 0.3s, visibility 0.3s;
    }
    :host([showing]) .scrim {
      opacity: 1;
      visibility: visible;
    }
    .dialog {
      background: var(--dialog-background);
      color: var(--text-color);
      border: 1px solid var(--border-color);
      border-radius: 8px;
      padding: 20px 30px;
      width: min(600px, 90vw);
      max-height: 80vh;
      overflow-y: auto;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
      position: relative;
      transform: scale(0.95);
      transition: transform 0.3s cubic-bezier(0.19, 1, 0.22, 1);
    }
    :host([showing]) .dialog {
        transform: scale(1);
    }
    h2 {
      margin-top: 0;
      color: var(--heading-color);
      border-bottom: 1px solid var(--border-color);
      padding-bottom: 10px;
    }
    ul {
      padding-left: 20px;
      line-height: 1.6;
    }
    li {
        margin-bottom: 10px;
    }
    strong {
        color: #fff;
        font-weight: 600;
    }
    .close-button {
      position: absolute;
      top: 10px;
      right: 10px;
      background: transparent;
      border: none;
      color: var(--text-color);
      font-size: 24px;
      cursor: pointer;
      line-height: 1;
      padding: 5px;
    }
    .close-button:hover {
        color: #fff;
    }
  `;

  @property({ type: Boolean, reflect: true }) showing = false;

  private hide() {
    this.dispatchEvent(new CustomEvent('close'));
  }

  override render() {
    if (!this.showing) return html``;
    return html`
      <div class="scrim" @click=${this.hide}>
        <div class="dialog" @click=${(e: Event) => e.stopPropagation()}>
          <button class="close-button" @click=${this.hide} aria-label="Close help">&times;</button>
          <h2>How to use PromptDJ</h2>
          <ul>
            <li><strong>Mix Prompts:</strong> Click and drag vertically on the large knobs to change the 'weight' of each musical prompt. You can also use your mouse wheel. Higher weights have more influence on the generated music.</li>
            <li><strong>Edit Prompts:</strong> Click on the text below a knob to write your own musical idea. Press Enter to save or Escape to cancel.</li>
            <li><strong>Play/Pause:</strong> Use the central play/pause button at the bottom to start and stop the music generation.</li>
            <li><strong>Volume:</strong> The slider below the play button controls the master volume.</li>
            <li><strong>DJ Random Shuffle:</strong> Enable this mode in the top-left to have the AI automatically mix between prompts for you. You can select a musical 'mood' to guide the shuffle.</li>
            <li><strong>MIDI Control:</strong>
                <ul>
                    <li>Click the <strong>MIDI</strong> button to connect a MIDI controller.</li>
                    <li>To assign a knob, click "CC:X" below a prompt knob. It will change to "Learn".</li>
                    <li>Move a knob or fader on your MIDI controller to assign it.</li>
                </ul>
            </li>
            <li><strong>Presets:</strong> In the top-right, you can save your current set of prompts as a preset, load a previously saved one, or delete presets.</li>
          </ul>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'help-dialog': HelpDialog;
  }
}
