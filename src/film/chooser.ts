/**
 * The film list behind 🎬: one button per film. A tap on a film closes the list and starts it in
 * the same tap, so music and voice may play (iOS, autoplay rules). Hidden films (the promo film)
 * have a hidden button for the recording tool.
 */
import type { Film } from './film';
import { FILM_STORIES, HIDDEN_STORIES, storyById } from './stories';

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

export const FILM_CHOICE_MARKUP = `
  <dialog class="about film-choice" id="film-choice" aria-labelledby="film-choice-title">
    <div class="about-head">
      <div><h2 id="film-choice-title">Filme</h2><p>Vorführungen in der echten App, mit Stimme und Musik</p></div>
      <button type="button" class="about-close" id="film-choice-close">Schließen</button>
    </div>
    <div class="about-body">
      <ul class="film-choice-list">
        ${FILM_STORIES.map((story) => `<li><button type="button" data-film="${story.id}">
          <span class="film-choice-icon" aria-hidden="true">🎬</span>
          <span class="film-choice-text"><strong>${escapeHtml(story.title)}</strong><small>${escapeHtml(story.summary)}</small></span>
          <span class="film-choice-length">${escapeHtml(story.length)}</span>
        </button></li>`).join('')}
      </ul>
      <div hidden>${HIDDEN_STORIES.map((story) => `<button type="button" tabindex="-1" data-film="${story.id}">${escapeHtml(story.title)}</button>`).join('')}</div>
      <p class="film-choice-hint">Ein Tipp ins Bild hält an. Ohne Ton erklären die Sprechblasen alles.</p>
    </div>
  </dialog>`;

/** Wires the list: `openers` open it, each film button starts its film. Returns a function that opens it. */
export function initFilmChooser(film: Film, openers: readonly Element[]): () => void {
  const dialog = document.querySelector<HTMLDialogElement>('#film-choice');
  if (!dialog) return () => undefined;
  const open = (): void => {
    if (!dialog.open && !film.isRunning) dialog.showModal();
  };
  const close = (): void => {
    if (dialog.open) dialog.close();
  };
  for (const opener of openers) opener.addEventListener('click', open);
  dialog.querySelector('#film-choice-close')?.addEventListener('click', close);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close();
  });
  for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-film]')) {
    const story = storyById(button.dataset.film ?? '');
    button.addEventListener('click', () => {
      close();
      if (story) film.start(story);
    });
  }
  return open;
}
