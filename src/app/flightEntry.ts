import { TOUR_ICON, type TourUi } from '../tour/tourUi';
import { BALDENEY_DEMO_ID } from '../flight/baldeneyDemo';
import './flightEntry.css';

export const FLIGHT_ENTRY_MARKUP = `
  <dialog class="about flight-entry" id="flight-entry" aria-labelledby="flight-entry-title">
    <header class="about-head">
      <h2 id="flight-entry-title">Tour in 3D erleben</h2>
      <button type="button" class="about-close" id="flight-entry-close">Schließen</button>
    </header>
    <div class="about-body">
      <button type="button" class="flight-entry-import" id="flight-entry-import" autofocus>${TOUR_ICON} Eigene GPX-Datei wählen</button>
      <input id="flight-entry-file" type="file" hidden />
      <p class="flight-entry-hint">Wähle die GPX-Datei aus „Dateien“ oder „Downloads“. Die Strecke bleibt auf diesem Gerät.</p>
      <p class="flight-entry-status" id="flight-entry-status" role="status"></p>
      <form class="flight-entry-saved" id="flight-entry-saved" hidden>
        <label for="flight-entry-select">Gespeicherte Tour</label>
        <div>
          <select id="flight-entry-select"></select>
          <button type="submit">Fliegen</button>
        </div>
      </form>
      <button type="button" class="flight-entry-example" id="flight-baldeney">Beispiel am Baldeneysee fliegen</button>
      <details>
        <summary>Woher bekomme ich eine GPX-Datei?</summary>
        <p>Exportiere deine Strecke aus einer Touren-App wie Komoot im GPX-Format und speichere die Datei auf diesem Gerät. Hier kannst du auch GPS-Aufzeichnungen als GPX laden.</p>
      </details>
    </div>
  </dialog>`;

/** Entry into the same tour flight for a new file, a locally saved tour or the example. */
export function initFlightEntry(root: HTMLElement, tours: TourUi, fly: (id: string) => void) {
  const dialog = root.querySelector<HTMLDialogElement>('#flight-entry')!;
  const fileInput = dialog.querySelector<HTMLInputElement>('#flight-entry-file')!;
  const importButton = dialog.querySelector<HTMLButtonElement>('#flight-entry-import')!;
  const report = dialog.querySelector<HTMLElement>('#flight-entry-status')!;
  const saved = dialog.querySelector<HTMLFormElement>('#flight-entry-saved')!;
  const selection = dialog.querySelector<HTMLSelectElement>('#flight-entry-select')!;
  const launch = saved.querySelector('button')!;
  const example = dialog.querySelector<HTMLButtonElement>('#flight-baldeney')!;
  let reading = false;
  let visit = 0;

  function showSaved(preferred = tours.active?.id): void {
    const list = tours.store.list();
    selection.replaceChildren(...list.map(({ name, id }) => new Option(name, id, false, id === preferred)));
    saved.hidden = list.length === 0;
  }

  function openTour(id: string): void {
    dialog.close();
    fly(id);
  }

  function setReading(value: boolean): void {
    reading = value;
    for (const control of [importButton, launch, selection, example]) control.disabled = value;
  }

  async function importAndFly(files: File[]): Promise<void> {
    const importingVisit = visit;
    setReading(true);
    report.textContent = 'GPX-Datei wird gelesen …';
    let status = '';
    try {
      const { tour, message } = await tours.importFiles(files, 'landing');
      if (!dialog.open) return;
      showSaved();
      if (importingVisit !== visit) return;
      if (tour) openTour(tour.id);
      else status = message;
    } catch {
      status = 'Die GPX-Datei konnte nicht geladen werden.';
    } finally {
      setReading(false);
      report.textContent = dialog.open && importingVisit === visit ? status : '';
      if (report.textContent) importButton.focus();
    }
  }

  function takeFiles(files: File[]): boolean {
    if (!dialog.open) return false;
    if (files.length && !reading) void importAndFly(files);
    return true;
  }

  root.querySelector('#flight-entry-open')!.addEventListener('click', () => {
    visit += 1;
    showSaved();
    dialog.showModal();
  });
  dialog.querySelector('#flight-entry-close')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (!reading) report.textContent = ''; });
  importButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files ?? []);
    fileInput.value = '';
    takeFiles(files);
  });
  saved.addEventListener('submit', (event) => {
    event.preventDefault();
    if (selection.value) openTour(selection.value);
  });
  example.addEventListener('click', () => openTour(BALDENEY_DEMO_ID));
  return { takeFiles };
}
