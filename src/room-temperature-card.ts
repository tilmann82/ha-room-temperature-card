import { css, html, LitElement, nothing, type PropertyValues } from "lit";
import { findSensorByDeviceClass, findTemperatureEntity, validateConfig } from "./config";
import {
  type CardView,
  computeView,
  INVALID_TEXT,
  UNAVAILABLE_TEXT,
  WARNING_TEXT,
} from "./display";
import { type ConfigForm, getConfigForm } from "./editor-schema";
import type { Hass, RoomTemperatureCardConfig } from "./types";

export class RoomTemperatureCard extends LitElement {
  static override properties = {
    hass: { attribute: false },
    _config: { state: true },
  };

  // `declare` verhindert, dass Klassenfelder die reaktiven Lit-Accessoren überschatten.
  declare hass?: Hass;
  declare _config?: RoomTemperatureCardConfig;

  setConfig(config: unknown): void {
    this._config = validateConfig(config);
  }

  getCardSize(): number {
    return 2;
  }

  getGridOptions(): { rows: number; columns: number; min_rows: number; min_columns: number } {
    return { rows: 2, columns: 6, min_rows: 2, min_columns: 3 };
  }

  static getStubConfig(hass?: Hass): Partial<RoomTemperatureCardConfig> {
    return {
      entity:
        findTemperatureEntity(hass) ??
        findSensorByDeviceClass(hass, "humidity") ??
        "sensor.temperatur",
    };
  }

  static getConfigForm(): ConfigForm {
    return getConfigForm();
  }

  static override styles = css`
    :host {
      display: block;
      height: 100%;
      min-width: 0;
    }
    ha-card {
      height: 100%;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      min-width: 0;
      padding: 16px;
      border-radius: var(--ha-card-border-radius, 12px);
      container-type: inline-size;
    }
    .title {
      color: var(--secondary-text-color);
      font-size: 0.8125rem; /* Footnote */
      line-height: 1.25;
      letter-spacing: 0.01em;
      margin-top: auto;
      margin-bottom: 4px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .value {
      color: var(--primary-text-color);
      font-size: clamp(1.75rem, 12cqi, 2.75rem);
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.1;
      margin-bottom: auto;
      font-variant-numeric: tabular-nums;
    }
    .value {
      transition: color 150ms ease-out;
    }
    .value.warning {
      color: var(--error-color, var(--primary-text-color));
    }
    .unit,
    .warning-word {
      color: var(--secondary-text-color);
      font-size: 0.5em;
      font-weight: 400;
    }
    .unit {
      margin-left: 4px;
    }
    .word-gap {
      font-size: 0.5em;
    }
    .unavailable {
      color: var(--secondary-text-color);
      font-size: 1.0625rem;
      font-weight: 400;
      letter-spacing: normal;
    }
    ha-card.interactive {
      position: relative;
      min-height: 44px;
      cursor: pointer;
      isolation: isolate;
    }
    ha-card.interactive::before {
      content: "";
      position: absolute;
      z-index: -1;
      inset: 0;
      border-radius: inherit;
      background: transparent;
      pointer-events: none;
      transition: background-color 150ms ease-out;
    }
    ha-card.interactive:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: -2px; /* innen, damit Grid-/Overflow-Container den Ring nicht abschneiden */
      box-shadow: inset 0 0 0 4px var(--primary-text-color); /* Doppelring: Kontrast >= 3:1 (WCAG 1.4.11) */
    }
    @media (hover: hover) {
      ha-card.interactive:hover::before {
        background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
      }
    }
    ha-card.interactive:active::before {
      background: color-mix(in srgb, var(--primary-text-color) 12%, transparent);
    }
    @media (prefers-reduced-motion: reduce) {
      *,
      *::before,
      *::after {
        transition-duration: 0.01ms !important;
      }
      .value {
        transition: none;
      }
    }
  `;

  private get interactive(): boolean {
    return this._config?.tap_action?.action !== "none";
  }

  private readonly handleClick = (event: MouseEvent): void => {
    // Pointer clicks (detail > 0) drop focus BEFORE firing: HA records the focused
    // node synchronously when hass-action opens the dialog and refocuses it on close;
    // Safari shows that programmatic refocus as :focus-visible. Blurring afterwards
    // is too late. Keyboard/synthetic clicks (detail === 0) keep focus.
    if (event.detail > 0) (event.currentTarget as HTMLElement).blur();
    this.fireAction();
  };

  private readonly handleKeydown = (event: KeyboardEvent): void => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (event.key === " ") event.preventDefault();
    if (event.repeat) return;
    this.fireAction();
  };

  private fireAction(): void {
    this.dispatchEvent(
      new CustomEvent("hass-action", {
        detail: { config: this._config, action: "tap" },
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected override shouldUpdate(changed: PropertyValues<this>): boolean {
    const onlyHassChanged = changed.size === 1 && changed.has("hass");
    if (!onlyHassChanged || !this._config) return true;

    const oldHass = changed.get("hass");
    const newHass = this.hass;
    if (!oldHass || !newHass) return true;

    const entity = this._config.entity;
    return (
      oldHass.states[entity] !== newHass.states[entity] ||
      oldHass.locale !== newHass.locale ||
      oldHass.language !== newHass.language
    );
  }

  protected override render() {
    if (!this._config) return nothing;
    const view = computeView(this._config, this.hass);

    if (!this.interactive) {
      return html`
        <ha-card>
          <div class="title">${view.title}</div>
          ${this.renderBody(view)}
        </ha-card>
      `;
    }

    return html`
      <ha-card
        class="interactive"
        role="button"
        tabindex="0"
        aria-label=${view.accessibleLabel}
        @click=${this.handleClick}
        @keydown=${this.handleKeydown}
      >
        <div class="title">${view.title}</div>
        ${this.renderBody(view)}
      </ha-card>
    `;
  }

  private renderBody(view: CardView) {
    if (view.kind === "unavailable") {
      return html`<div class="value unavailable" role="status">${UNAVAILABLE_TEXT}</div>`;
    }
    if (view.kind === "invalid") {
      return html`<div class="value unavailable" role="status">${INVALID_TEXT}</div>`;
    }
    const unit = view.unit ? html`<span class="unit">${view.unit}</span>` : nothing;
    if (!view.warning) {
      return html`<div class="value">${view.value}${unit}</div>`;
    }
    const word = WARNING_TEXT[view.warning];
    return view.unit
      ? html`<div class="value warning">${view.value}<span class="unit">${view.unit}</span><span class="word-gap"> </span><span class="warning-word">${word}</span></div>`
      : html`<div class="value warning">${view.value}<span class="word-gap"> </span><span class="warning-word">${word}</span></div>`;
  }
}

if (!customElements.get("room-temperature-card")) {
  customElements.define("room-temperature-card", RoomTemperatureCard);
}
