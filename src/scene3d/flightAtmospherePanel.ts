import { archiveUrl, readArchive, sunLabel, tourClock, weatherLabel, weatherSymbol, type AtmosphereChoice, type AtmosphereSample, type WeatherSymbol } from '../flight/atmosphere';
import type { GeoPoint } from '../flight/localFrame';
import type { TimeProfile } from '../tour/timeProfile';

const MARKUP = `
  <div class="flight-atmosphere-head">
    <h2>Tourzeit und Wetter</h2>
    <button type="button" class="flight-atmosphere-close" aria-label="Tourzeit und Wetter schließen">✕</button>
  </div>
  <div class="flight-atmosphere-archive" hidden>
    <label><input type="checkbox" class="flight-weather-enabled" /> <span class="flight-weather-option">Archivwetter automatisch laden und verwenden</span></label>
    <p class="flight-weather-source">Open-Meteo erhält dafür die grobe Tourregion und die Tourtage. Die Wetterwerte sind Modellschätzungen.</p>
    <button type="button" class="flight-weather-load" hidden>Erneut versuchen</button>
    <p class="flight-weather-result" role="status" hidden></p>
    <p class="flight-weather-detail" hidden></p>
  </div>
  <p class="flight-weather-no-time" hidden>Archivwetter gibt es für GPX-Touren mit aufgezeichneter Uhrzeit.</p>
  <label class="flight-atmosphere-preview" hidden>Datum und Uhrzeit der Sonnenvorschau
    <input type="datetime-local" />
  </label>
  <label class="flight-atmosphere-light"><input type="checkbox" /> Licht nach Tourzeit</label>
  <label><input type="checkbox" class="flight-sunny" /> Sonnige Lichtstimmung</label>
  <p>In der Touransicht hellt sonniges Licht auch bei bedecktem Archivwetter auf.</p>
  <p class="flight-atmosphere-sun" hidden></p>
`;

const WEATHER_GLYPH: Record<WeatherSymbol, string> = {
  sun: '☀', partly: '⛅', cloud: '☁', rain: '☂', snow: '❄', fog: '≋', storm: 'ϟ', moon: '☾',
};

const WEATHER_PREFERENCE = 'bergfuchs.flight.archive-weather';

export function archiveWeatherEnabled(): boolean {
  try { return localStorage.getItem(WEATHER_PREFERENCE) !== 'off'; } catch { return true; }
}

export class FlightAtmospherePanel {
  private readonly root = document.createElement('section');
  private readonly $ = <T extends HTMLElement>(selector: string) => this.root.querySelector<T>(selector)!;
  private request: AbortController | null = null;
  pending: Promise<void> | null = null;
  private choice: AtmosphereChoice;
  private caption = '';
  private sample: AtmosphereSample | null = null;

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  constructor(
    parent: HTMLElement,
    private readonly button: HTMLButtonElement,
    private readonly times: TimeProfile | null | undefined,
    private readonly center: GeoPoint,
    choice: AtmosphereChoice,
    private readonly change: (choice: AtmosphereChoice) => void,
    private readonly beforeOpen: () => void,
  ) {
    this.choice = choice;
    this.root.className = 'flight-atmosphere-panel';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Tourzeit und Wetter');
    this.root.innerHTML = MARKUP;
    this.root.hidden = true;
    parent.append(this.root);
    this.button.hidden = false;
    this.button.addEventListener('click', () => {
      if (this.root.hidden) this.open();
      else this.hide();
    });
    this.$('.flight-atmosphere-close').addEventListener('click', () => this.hide(true));
    this.root.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.hide(true);
    });
    const sunlight = this.$<HTMLInputElement>('.flight-atmosphere-light input');
    sunlight.checked = choice.sunlight;
    sunlight.addEventListener('change', () => this.setChoice({ ...this.choice, sunlight: sunlight.checked }));
    const sunny = this.$<HTMLInputElement>('.flight-sunny');
    sunny.checked = Boolean(choice.sunny);
    sunny.addEventListener('change', () => this.setChoice({ ...this.choice, sunny: sunny.checked }));
    const example = !times && Boolean(choice.previewTimeline);
    this.$('.flight-atmosphere-preview').hidden = Boolean(times) || example;
    const preview = this.$<HTMLInputElement>('.flight-atmosphere-preview input');
    if (choice.previewTime !== undefined) {
      const time = new Date(choice.previewTime);
      preview.value = new Date(choice.previewTime - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    }
    preview.addEventListener('change', () => {
      const time = new Date(preview.value).getTime();
      this.setChoice({ ...this.choice, previewTime: Number.isFinite(time) ? time : undefined });
    });
    this.$('.flight-atmosphere-archive').hidden = !times && !example;
    this.$('.flight-weather-no-time').hidden = Boolean(times) || example;
    if (example) {
      this.$('.flight-weather-option').textContent = 'Archivwetter für die Vorschau verwenden';
      this.$('.flight-weather-source').textContent = 'Die Tourzeit ist eine Vorschau. Die regionalen Modellwerte von Open-Meteo sind in der Demo enthalten.';
    }
    const enabled = this.$<HTMLInputElement>('.flight-weather-enabled');
    enabled.checked = choice.archiveWeather !== false;
    enabled.addEventListener('change', () => {
      try { localStorage.setItem(WEATHER_PREFERENCE, enabled.checked ? 'on' : 'off'); } catch { /* Session choice. */ }
      this.setChoice({ ...this.choice, archiveWeather: enabled.checked });
      this.syncWeather();
    });
    this.$('.flight-weather-load').addEventListener('click', () => this.loadWeather());
    this.syncWeather();
  }

  private setChoice(choice: AtmosphereChoice): void {
    this.choice = choice;
    this.change(choice);
  }

  private weatherStatus(message: string): void {
    const text = this.$('.flight-weather-result');
    text.hidden = !message;
    text.textContent = message;
  }

  private syncWeather(): void {
    if (!this.times && !this.choice.previewTimeline) return;
    if (this.choice.archiveWeather === false) {
      this.request?.abort();
      this.request = null;
      this.pending = null;
      this.$('.flight-weather-load').hidden = true;
      this.weatherStatus('');
    } else if (this.choice.weather?.length) {
      this.weatherStatus('Archivwetter ist für Tourflug und Film verfügbar.');
    } else if (this.times) this.loadWeather();
    else this.weatherStatus('Für diese Vorschau liegt kein Archivwetter vor.');
  }

  private loadWeather(): void {
    if (!this.times || this.request || this.choice.archiveWeather === false) return;
    this.$('.flight-weather-load').hidden = true;
    this.weatherStatus('Archivwetter wird geladen …');
    const request = this.request = new AbortController();
    this.pending = this.fetchWeather(this.times, request);
  }

  private async fetchWeather(times: TimeProfile, request: AbortController): Promise<void> {
    const timeout = window.setTimeout(() => request.abort(), 12_000);
    try {
      const response = await fetch(archiveUrl(this.center, times), { signal: request.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!response.ok && response.status !== 400) throw new Error();
      const weather = response.ok ? readArchive(await response.json()) : [];
      if (this.request !== request || request.signal.aborted) return;
      const start = times.start;
      const end = start + (times.seconds.at(-1) ?? 0) * 1_000;
      const hours = weather.filter(({ time }) => time <= end && time + 3_600_000 > start);
      if (!hours.length) {
        this.weatherStatus('Für diese Tourzeit liegen im Archiv noch keine Daten vor.');
        this.$('.flight-weather-load').hidden = false;
        return;
      }
      this.setChoice({ ...this.choice, weather: hours });
      this.weatherStatus('Archivwetter ist für Tourflug und Film verfügbar.');
    } catch {
      if (this.request !== request) return;
      this.weatherStatus('Archivwetter konnte gerade nicht geladen werden.');
      this.$('.flight-weather-load').hidden = false;
    } finally {
      window.clearTimeout(timeout);
      if (this.request === request) {
        this.request = null;
        this.pending = null;
      }
    }
  }

  update(sample: AtmosphereSample | null): void {
    this.sample = sample;
    const caption = sample?.time != null ? `Wetter & Tourzeit · ${tourClock(sample.time)}` : 'Wetter & Tourzeit';
    const weather = sample?.weather;
    const glyph = weather ? WEATHER_GLYPH[weatherSymbol(weather, sample.sun)] : '◷';
    const display = `${glyph} ${caption}`;
    if (display !== this.caption) {
      this.button.textContent = display;
      this.caption = display;
    }
    const label = weather ? `${caption} · ${weatherLabel(weather)}` : caption;
    if (this.button.getAttribute('aria-label') !== label) this.button.setAttribute('aria-label', label);
    if (this.root.hidden) return;
    const sun = this.$('.flight-atmosphere-sun');
    const text = sample?.sun ? sunLabel(sample.sun) : '';
    if (sun.textContent !== text) sun.textContent = text;
    sun.hidden = !text;
    const detail = this.$('.flight-weather-detail');
    const values = weather && [
      weatherLabel(weather),
      weather.cloudCover !== null && `${Math.round(weather.cloudCover)} % Wolken`,
      weather.windSpeed !== undefined && `Wind ${Math.round(weather.windSpeed)} km/h`,
      weather.precipitation !== undefined && `${weather.precipitation.toLocaleString('de-DE')} mm Niederschlag in der Stunde`,
    ].filter(Boolean).join(' · ');
    if (detail.textContent !== (values || '')) detail.textContent = values || '';
    detail.hidden = !values;
  }

  open(): void {
    if (!this.root.hidden) return;
    this.beforeOpen();
    this.root.hidden = false;
    this.button.setAttribute('aria-expanded', 'true');
    this.update(this.sample);
    this.$<HTMLButtonElement>('.flight-atmosphere-close').focus();
  }

  hide(focus = false): void {
    if (this.root.hidden) return;
    this.root.hidden = true;
    this.button.setAttribute('aria-expanded', 'false');
    if (focus) {
      const collapsed = this.button.closest('details:not([open])');
      (collapsed?.querySelector('summary') ?? this.button).focus();
    }
  }

  close(): void {
    this.request?.abort();
    this.request = null;
    this.pending = null;
    this.root.remove();
  }
}
