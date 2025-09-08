/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import { css, html, LitElement } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import { Prompt } from '../types';

@customElement('audio-visualizer')
export class AudioVisualizer extends LitElement {
  // FIX: The class must extend LitElement to be a custom element.
  static override styles = css`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    canvas {
      width: 100%;
      height: 100%;
    }
  `;

  @property({ type: Object })
  frequencyData: Uint8Array | null = null;

  @property({ type: Object })
  prompts: Map<string, Prompt> = new Map();

  @property({ type: Number })
  audioLevel = 0;

  @query('canvas')
  private canvas!: HTMLCanvasElement;
  private canvasCtx!: CanvasRenderingContext2D;
  private resizeObserver: ResizeObserver;

  constructor() {
    super();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
  }

  override connectedCallback() {
      super.connectedCallback();
      this.resizeObserver.observe(this);
  }

  override disconnectedCallback() {
      super.disconnectedCallback();
      this.resizeObserver.unobserve(this);
  }

  private handleResize() {
    if (!this.canvas) return;

    // Defer canvas resizing and drawing to the next animation frame
    // to avoid ResizeObserver loop errors.
    requestAnimationFrame(() => {
      const { clientWidth, clientHeight } = this;
      const dpr = window.devicePixelRatio || 1;
      this.canvas.width = clientWidth * dpr;
      this.canvas.height = clientHeight * dpr;
      this.draw();
    });
  }

  override firstUpdated() {
    this.canvasCtx = this.canvas.getContext('2d')!;
    this.handleResize();
  }

  override updated(changedProperties: Map<string, unknown>) {
    if (changedProperties.has('frequencyData') || changedProperties.has('prompts') || changedProperties.has('audioLevel')) {
      requestAnimationFrame(() => this.draw());
    }
  }

  private hexToRgb(hex: string): { r: number; g: number; b: number } | null {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result
      ? {
          r: parseInt(result[1], 16),
          g: parseInt(result[2], 16),
          b: parseInt(result[3], 16),
        }
      : null;
  }

  private blendColors(prompts: Prompt[]): string {
    if (prompts.length === 0) {
      return 'rgba(255, 255, 255, 0.6)';
    }

    let totalWeight = 0;
    let r = 0, g = 0, b = 0;

    prompts.forEach(p => {
      const color = this.hexToRgb(p.color);
      if (color && p.weight > 0) {
        totalWeight += p.weight;
        r += color.r * p.weight;
        g += color.g * p.weight;
        b += color.b * p.weight;
      }
    });

    if (totalWeight === 0) {
      return 'rgba(255, 255, 255, 0.6)';
    }

    return `rgba(${Math.round(r / totalWeight)}, ${Math.round(g / totalWeight)}, ${Math.round(b / totalWeight)}, 0.6)`;
  }

  private draw() {
    if (!this.canvasCtx) return;

    const { width, height } = this.canvas;
    this.canvasCtx.clearRect(0, 0, width, height);
    
    const activePrompts = Array.from(this.prompts.values()).filter(p => p.weight > 0);
    const blendedColor = this.blendColors(activePrompts);

    this.drawBackgroundSpectrum(blendedColor);
    this.drawPromptOrbs();
  }

  private drawBackgroundSpectrum(color: string) {
    if (!this.frequencyData) return;

    const { width, height } = this.canvas;
    const bufferLength = this.frequencyData.length;
    const barWidth = width / bufferLength;
    let x = 0;
    
    this.canvasCtx.fillStyle = color;

    for (let i = 0; i < bufferLength; i++) {
      const barHeight = (this.frequencyData[i] / 255) * height;
      this.canvasCtx.fillRect(x, height - barHeight, barWidth, barHeight);
      x += barWidth;
    }
  }
  
  private drawPromptOrbs() {
    const { width, height } = this.canvas;
    const promptArray = Array.from(this.prompts.values());
    const promptCount = promptArray.length;
    const spacing = width / (promptCount + 1);

    promptArray.forEach((prompt, i) => {
      const x = spacing * (i + 1);
      
      const weightRatio = Math.min(prompt.weight / 2.0, 1.0);
      const y = height - (height * 0.75 * weightRatio) - (height * 0.15); 
      
      const baseRadius = height * 0.08;
      const radius = baseRadius + (weightRatio * baseRadius * 2);
      const audioPulse = this.audioLevel * radius * 0.2;
      const finalRadius = radius + (weightRatio > 0 ? audioPulse : 0);
      const glow = weightRatio * 20;

      // Draw orb
      this.canvasCtx.save();
      this.canvasCtx.fillStyle = prompt.color;
      this.canvasCtx.shadowColor = prompt.color;
      this.canvasCtx.shadowBlur = glow;
      this.canvasCtx.globalAlpha = 0.4 + weightRatio * 0.6;

      this.canvasCtx.beginPath();
      this.canvasCtx.arc(x, y, finalRadius, 0, Math.PI * 2);
      this.canvasCtx.fill();
      
      // Draw inner core
      this.canvasCtx.globalAlpha = 1;
      this.canvasCtx.shadowBlur = 0;
      this.canvasCtx.fillStyle = '#fff';
      this.canvasCtx.beginPath();
      this.canvasCtx.arc(x, y, finalRadius * 0.2, 0, Math.PI * 2);
      this.canvasCtx.fill();

      this.canvasCtx.restore();
    });
  }

  override render() {
    return html`<canvas></canvas>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'audio-visualizer': AudioVisualizer;
  }
}
