import type { PhotoClues, PhotoPlace } from '../flight/photoPlace';
import { suggestTourPhotos, type PhotoMatch } from '../flight/photoSuggestions';
import { drawThumb, readPhoto, readPhotoClues } from './photos';

export interface PhotoCandidate {
  name: string;
  read(): File;
}

/** Preview the candidates. Only the confirmed images are copied into the flight. */
export function choosePhotos(entries: PhotoCandidate[], limit: number, length: number, place: (clues: PhotoClues) => PhotoPlace, signal: AbortSignal): Promise<PhotoCandidate[]> {
  if (signal.aborted) return Promise.resolve([]);
  const dialog = document.createElement('dialog');
  dialog.className = 'fp-archive';
  dialog.setAttribute('aria-labelledby', 'fp-archive-title');
  dialog.innerHTML = `
    <header>
      <h2 id="fp-archive-title">Fotos für die Tour auswählen</h2>
      <p>Wähle bis zu ${limit} ${limit === 1 ? 'Foto' : 'Fotos'} für Tourflug und Film.</p>
    </header>
    <div class="fp-archive-grid"></div>
    <footer>
      <p class="fp-archive-count" role="status"></p>
      <p class="fp-suggestion" role="status" hidden></p>
      <div class="fp-actions">
        <button type="button" class="fp-suggest">Vorschlag wählen</button>
        <button type="button" class="fp-archive-cancel">Abbrechen</button>
        <button type="button" class="fp-archive-confirm fp-primary">Fotos übernehmen</button>
      </div>
    </footer>
    <dialog class="fp-preview" aria-labelledby="fp-candidate-title">
      <header class="fp-top">
        <h2 id="fp-candidate-title"></h2>
        <button type="button" class="fp-x" aria-label="Großes Foto schließen">✕</button>
      </header>
      <div class="fp-candidate-picture"></div>
    </dialog>
  `;
  const grid = dialog.querySelector<HTMLElement>('.fp-archive-grid')!;
  const count = dialog.querySelector<HTMLElement>('.fp-archive-count')!;
  const confirm = dialog.querySelector<HTMLButtonElement>('.fp-archive-confirm')!;
  const cards = new Map<Element, { entry: PhotoCandidate; canvas: HTMLCanvasElement; input: HTMLInputElement; caption: HTMLElement }>();
  const previewDialog = dialog.querySelector<HTMLDialogElement>('.fp-preview')!;
  const previewPicture = previewDialog.querySelector<HTMLElement>('.fp-candidate-picture')!;
  previewDialog.querySelector('button')!.addEventListener('click', () => previewDialog.close());
  previewDialog.addEventListener('close', () => previewPicture.replaceChildren());
  const selected = new Set<PhotoCandidate>();
  const unreadable = new Set<PhotoCandidate>();

  const suggest = dialog.querySelector<HTMLButtonElement>('.fp-suggest')!;
  const summary = dialog.querySelector<HTMLElement>('.fp-suggestion')!;
  let suggesting = false;
  suggest.addEventListener('click', async () => {
    suggesting = true;
    suggest.disabled = true;
    updateSelection();
    summary.hidden = false;
    summary.textContent = 'Aufnahmezeit und GPS-Ort werden geprüft …';
    const matches: (PhotoMatch | null)[] = [];
    for (const entry of entries) {
      if (!dialog.open || signal.aborted) return;
      try {
        const clues = await readPhotoClues(entry.read());
        matches.push({ place: place(clues), takenAt: clues.time?.time });
      } catch {
        matches.push(null);
        unreadable.add(entry);
      }
    }
    if (!dialog.open || signal.aborted) return;
    selected.clear();
    const readable = matches.map((match, index) => unreadable.has(entries[index]) ? null : match);
    for (const index of suggestTourPhotos(readable, limit, length)) selected.add(entries[index]);
    for (const [index, { entry, input, caption }] of Array.from(cards.values()).entries()) {
      input.checked = selected.has(entry);
      if (!unreadable.has(entry)) caption.textContent = matches[index]?.place.afterTour ? `${entry.name} · Schlussfoto` : entry.name;
    }
    suggesting = false;
    updateSelection();
    summary.textContent = selected.size
      ? 'Vorschlag über die Strecke verteilt. Du kannst einzelne Fotos tauschen.'
      : 'Für diese Auswahl gibt es keinen Vorschlag.';
    suggest.disabled = false;
  });

  function updateSelection(): void {
    count.textContent = `${selected.size} von ${limit} ausgewählt`;
    confirm.disabled = suggesting || !selected.size;
    for (const { entry, input } of cards.values()) {
      input.disabled = suggesting || unreadable.has(entry) || (selected.size === limit && !input.checked);
    }
  }

  // Decode visible thumbnails one at a time to keep memory low on phones.
  const visible = new Set<Element>();
  let loading = false;
  async function loadVisible(): Promise<void> {
    if (loading) return;
    loading = true;
    while (dialog.open && visible.size) {
      const card = visible.values().next().value!;
      visible.delete(card);
      observer.unobserve(card);
      const { entry, canvas, input, caption } = cards.get(card)!;
      try {
        const preview = await readPhoto(entry.read(), 192);
        if (dialog.open) drawThumb(canvas, preview.canvas, 96);
      } catch {
        unreadable.add(entry);
        selected.delete(entry);
        input.checked = false;
        caption.textContent = `${entry.name} · unlesbar`;
        updateSelection();
      }
    }
    loading = false;
  }

  const observer = new IntersectionObserver((changes) => {
    for (const { target, isIntersecting } of changes) {
      if (isIntersecting) visible.add(target);
      else visible.delete(target);
    }
    void loadVisible();
  }, { root: grid });

  for (const entry of entries) {
    const card = document.createElement('div');
    card.className = 'fp-archive-card';
    const check = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => {
      if (input.checked) selected.add(entry);
      else selected.delete(entry);
      updateSelection();
    });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    canvas.setAttribute('aria-hidden', 'true');
    const caption = document.createElement('span');
    caption.textContent = entry.name;
    caption.title = entry.name;
    const preview = document.createElement('button');
    preview.type = 'button';
    preview.className = 'fp-archive-preview';
    preview.setAttribute('aria-label', `${entry.name} groß ansehen`);
    preview.append(canvas);
    preview.addEventListener('click', async () => {
      if (previewDialog.open) return;
      try {
        const { canvas: large } = await readPhoto(entry.read(), 1_200);
        if (!dialog.open || previewDialog.open) return;
        large.setAttribute('role', 'img');
        large.setAttribute('aria-label', entry.name);
        previewDialog.querySelector('h2')!.textContent = entry.name;
        previewPicture.replaceChildren(large);
        previewDialog.showModal();
      } catch {
        unreadable.add(entry);
        selected.delete(entry);
        input.checked = false;
        caption.textContent = `${entry.name} · unlesbar`;
        updateSelection();
      }
    });
    check.append(input, caption);
    card.append(preview, check);
    cards.set(card, { entry, canvas, input, caption });
    grid.append(card);
    observer.observe(card);
  }
  updateSelection();

  return new Promise((resolve) => {
    const cancel = () => {
      if (previewDialog.open) previewDialog.close();
      dialog.close();
    };
    dialog.querySelector('.fp-archive-cancel')!.addEventListener('click', cancel);
    confirm.addEventListener('click', () => dialog.close('confirm'));
    signal.addEventListener('abort', cancel, { once: true });
    dialog.addEventListener('close', () => {
      signal.removeEventListener('abort', cancel);
      observer.disconnect();
      dialog.remove();
      resolve(dialog.returnValue === 'confirm' ? entries.filter((entry) => selected.has(entry)) : []);
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  });
}
