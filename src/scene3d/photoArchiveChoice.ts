import type { PhotoArchive, PhotoArchiveEntry } from './photoArchive';
import { drawThumb, readPhoto } from './photos';

/** Show the ZIP contents and keep only the photos the user confirms. */
export function chooseArchivePhotos(archive: PhotoArchive, limit: number, signal: AbortSignal): Promise<PhotoArchiveEntry[]> {
  if (signal.aborted) return Promise.resolve([]);
  const dialog = document.createElement('dialog');
  dialog.className = 'fp-archive';
  dialog.setAttribute('aria-labelledby', 'fp-archive-title');
  dialog.innerHTML = `
    <header>
      <h2 id="fp-archive-title">Fotos aus dem ZIP auswählen</h2>
      <p>Wähle bis zu ${limit} ${limit === 1 ? 'Foto' : 'Fotos'} für Tourflug und Film.</p>
    </header>
    <div class="fp-archive-grid"></div>
    <footer>
      <p class="fp-archive-count" role="status"></p>
      <div class="fp-actions">
        <button type="button" class="fp-archive-cancel">Abbrechen</button>
        <button type="button" class="fp-archive-confirm fp-primary">Fotos übernehmen</button>
      </div>
    </footer>
  `;
  const grid = dialog.querySelector<HTMLElement>('.fp-archive-grid')!;
  const count = dialog.querySelector<HTMLElement>('.fp-archive-count')!;
  const confirm = dialog.querySelector<HTMLButtonElement>('.fp-archive-confirm')!;
  const cards = new Map<Element, { entry: PhotoArchiveEntry; canvas: HTMLCanvasElement; input: HTMLInputElement; caption: HTMLElement }>();
  const selected = new Set<PhotoArchiveEntry>();
  const unreadable = new Set<PhotoArchiveEntry>();

  function updateSelection(): void {
    count.textContent = `${selected.size} von ${limit} ausgewählt`;
    confirm.disabled = !selected.size;
    for (const { entry, input } of cards.values()) {
      input.disabled = unreadable.has(entry) || (selected.size === limit && !input.checked);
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
        const preview = await readPhoto(archive.read(entry), 192);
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

  for (const entry of archive.entries) {
    const card = document.createElement('label');
    card.className = 'fp-archive-card';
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
    caption.title = entry.path;
    card.append(input, canvas, caption);
    cards.set(card, { entry, canvas, input, caption });
    grid.append(card);
    observer.observe(card);
  }
  updateSelection();

  return new Promise((resolve) => {
    const cancel = () => dialog.close();
    dialog.querySelector('.fp-archive-cancel')!.addEventListener('click', cancel);
    confirm.addEventListener('click', () => dialog.close('confirm'));
    signal.addEventListener('abort', cancel, { once: true });
    dialog.addEventListener('close', () => {
      signal.removeEventListener('abort', cancel);
      observer.disconnect();
      dialog.remove();
      resolve(dialog.returnValue === 'confirm' ? archive.entries.filter((entry) => selected.has(entry)) : []);
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  });
}
