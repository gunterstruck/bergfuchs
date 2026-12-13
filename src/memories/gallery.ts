import { shareOrDownload } from '../app/shareFile';
import { playBuffered } from '../app/videoPlayback';
import { deleteMemory, listMemories, type Memory } from './store';

export function initMemories(button: HTMLElement, openFlight: (id: string) => void): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'about';
  dialog.setAttribute('aria-labelledby', 'memories-title');
  dialog.innerHTML = `
    <header class="about-head">
      <div><h2 id="memories-title">Meine Erinnerungen</h2><p>Auf diesem Gerät gespeichert</p></div>
      <button type="button" class="about-close">Schließen</button>
    </header>
    <div class="about-body">
      <p role="status"></p>
      <div class="memory-list"></div>
      <video controls playsinline preload="auto" hidden aria-label="Gespeicherter Film"></video>
    </div>`;
  document.body.append(dialog);
  const list = dialog.querySelector('.memory-list')!;
  const status = dialog.querySelector('[role="status"]')!;
  const video = dialog.querySelector('video')!;
  let videoUrl = '';
  let playAbort: AbortController | null = null;

  function stopVideo(): void {
    playAbort?.abort();
    playAbort = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.hidden = true;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoUrl = '';
  }

  function action(parent: HTMLElement, label: string, handler: () => void): void {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = label;
    control.addEventListener('click', handler);
    parent.append(control);
  }

  function addMemory(memory: Memory): void {
    const card = document.createElement('section');
    const title = document.createElement('h3');
    title.textContent = memory.tour.name;
    const details = document.createElement('p');
    details.textContent = `${new Date(memory.updated).toLocaleDateString('de-DE')} · ${memory.photos.length} ${memory.photos.length === 1 ? 'Foto' : 'Fotos'}${memory.film ? ' · Film' : ''}`;
    const actions = document.createElement('div');
    actions.className = 'memory-actions';
    action(actions, 'Tourflug öffnen', () => {
      dialog.close();
      openFlight(memory.id);
    });
    const film = memory.film;
    if (film) {
      action(actions, 'Film ansehen', () => {
        stopVideo();
        videoUrl = URL.createObjectURL(film.blob);
        video.src = videoUrl;
        video.hidden = false;
        card.append(video);
        video.focus();
        playAbort = new AbortController();
        void playBuffered(video, { signal: playAbort.signal });
      });
      action(actions, 'Film teilen oder exportieren', () => {
        void shareOrDownload(new File([film.blob], film.name, { type: 'video/mp4' }), memory.tour.name);
      });
    }
    action(actions, 'Löschen', () => {
      if (!window.confirm(`„${memory.tour.name}“ aus den Erinnerungen löschen?`)) return;
      void deleteMemory(memory.id).then(() => {
        if (card.contains(video)) {
          stopVideo();
          list.after(video);
        }
        card.remove();
        if (!list.childElementCount) status.textContent = 'Noch keine Erinnerungen. Speichere eine im Tourflug.';
      }, () => {
        status.textContent = 'Die Erinnerung konnte nicht gelöscht werden.';
      });
    });
    card.append(title, details, actions);
    list.append(card);
  }

  dialog.querySelector('.about-close')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    stopVideo();
    list.after(video);
    list.replaceChildren();
  });
  button.addEventListener('click', async () => {
    if (dialog.open) return;
    dialog.showModal();
    status.textContent = 'Erinnerungen werden geladen …';
    try {
      const memories = await listMemories();
      if (!dialog.open) return;
      status.textContent = memories.length ? '' : 'Noch keine Erinnerungen. Speichere eine im Tourflug.';
      for (const memory of memories.sort((a, b) => b.updated - a.updated)) addMemory(memory);
    } catch {
      status.textContent = 'Der lokale Speicher ist gerade nicht verfügbar.';
    }
  });
}
