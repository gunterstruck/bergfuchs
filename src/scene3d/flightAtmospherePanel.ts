import { archiveUrl, readArchive, sunLabel, tourClock, weatherLabel, weatherSymbol, type AtmosphereChoice, type AtmosphereSample, type WeatherSymbol } from '../flight/atmosphere';
import type { GeoPoint } from '../flight/localFrame';
import type { TimeProfile } from '../tour/timeProfile';

const MARKUP = `
  <div class="flight-atmosphere-head">
    <h2>Tourzeit und Wetter</h2>
    <button type="button" class="flight-atmosphere-close" aria-label="Tourzeit und Wetter schließen">✕</button>
  </div>
  <div class="flight-atmosphere-archive" hidden>
    <button type="button" class="flight-weather-load" aria-describedby="flight-weather-about">Archivwetter laden</button>
    <p id="flight-weather-about">Open-Meteo erhält für den Abruf die grobe Tourregion und die Tourtage. Die Wetterwerte sind Modellschätzungen.</p>
    <p class="flight-weather-result" role="status" hidden></p>
    <p class="flight-weather-detail" hidden></p>
  </div>
  <p class="flight-weather-no-time" hidden>Archivwetter gibt es für GPX-Touren mit aufgezeichneter Uhrzeit.</p>
  <label class="flight-atmosphere-preview" hidden>Datum und Uhrzeit der Sonnenvorschau
    <input type="datetime-local" />
  </label>
  <label class="flight-atmosphere-light"><input type="checkbox" /> Licht nach Tourzeit</label>
  <p class="flight-atmosphere-sun" hidden></p>
`;

const WEATHER_GLYPH: Record<WeatherSymbol, string> = {
  sun: '☀', partly: '⛅', cloud: '☁', rain: '☂', snow: '❄', fog: '≋', storm: 'ϟ', moon: '☾',
};

export class FlightAtmospherePanel {
  private readonly root = document.createElement('section');
  private readonly $ = <T extends HTMLElement>(selector: string) => this.root.querySelector<T>(selector)!;
  private readonly request = new AbortController();
  private choice: AtmosphereChoice;
  private caption = '';
  private sample: AtmosphereSample | null = null;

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
    this.$('.flight-atmosphere-preview').hidden = Boolean(times);
    const preview = this.$<HTMLInputElement>('.flight-atmosphere-preview input');
    if (choice.previewTime !== undefined) {
      const time = new Date(choice.previewTime);
      preview.value = new Date(choice.previewTime - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    }
    preview.addEventListener('change', () => {
      const time = new Date(preview.value).getTime();
      this.setChoice({ ...this.choice, previewTime: Number.isFinite(time) ? time : undefined });
    });
    this.$('.flight-atmosphere-archive').hidden = !times;
    this.$('.flight-weather-no-time').hidden = Boolean(times);
    const load = this.$<HTMLButtonElement>('.flight-weather-load');
    load.addEventListener('click', () => void this.loadWeather(load));
    if (choice.weather?.length) {
      const hasDetails = choice.weather.some(({ windSpeed, precipitation }) => windSpeed !== undefined || precipitation !== undefined);
      load.hidden = hasDetails;
      load.textContent = 'Archivwetter aktualisieren';
      this.$('#flight-weather-about').hidden = hasDetails;
      this.weatherStatus('Archivwetter ist für Tourflug und Film verfügbar.');
    }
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

  private async loadWeather(button: HTMLButtonElement): Promise<void> {
    if (!this.times || button.disabled) return;
    button.disabled = true;
    this.weatherStatus('Archivwetter wird geladen …');
    const request = new AbortController();
    const cancel = () => request.abort();
    this.request.signal.addEventListener('abort', cancel, { once: true });
    const timeout = window.setTimeout(cancel, 15_000);
    try {
      const response = await fetch(archiveUrl(this.center, this.times), { signal: request.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (response.status === 400) {
        this.weatherStatus('Für diese Tourzeit liegen im Archiv noch keine Daten vor.');
        return;
      }
      if (!response.ok) throw new Error();
      const weather = readArchive(await response.json());
      if (this.request.signal.aborted) return;
      const start = this.times.start;
      const end = start + (this.times.seconds.at(-1) ?? 0) * 1_000;
      const hours = weather.filter(({ time }) => time <= end && time + 3_600_000 > start);
      if (!hours.length) {
        this.weatherStatus('Für diese Tourzeit liegen im Archiv noch keine Daten vor.');
        return;
      }
      this.setChoice({ ...this.choice, weather: hours });
      button.hidden = true;
      this.$('#flight-weather-about').hidden = true;
      this.weatherStatus('Archivwetter ist für Tourflug und Film verfügbar.');
    } catch {
      if (!this.request.signal.aborted) this.weatherStatus('Archivwetter konnte gerade nicht geladen werden. Versuche es später erneut.');
    } finally {
      window.clearTimeout(timeout);
      this.request.signal.removeEventListener('abort', cancel);
      button.disabled = false;
    }
  }

  update(sample: AtmosphereSample | null): void {
    this.sample = sample;
    const caption = sample ? `Wetter & Tourzeit · ${tourClock(sample.time)}` : 'Wetter & Tourzeit';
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
    if (focus) this.button.focus();
  }

  close(): void {
    this.request.abort();
    this.root.remove();
  }
}
