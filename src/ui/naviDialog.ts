/**
 * „Mit Navi-App hinfahren“: a small dialog with Rad / Zu Fuß, the map apps that fit this device and
 * the coordinates to copy. It only opens links on a tap; BergFuchs itself sends nothing.
 * Shared by the info sheet of a target, the tour sheet and the tour card on the start page.
 */
import './navi.css';
import { coordinateText, naviLinks, platformOf, type NaviMode, type NaviTarget } from './navHandoff';

export interface NaviRequest {
  target: NaviTarget;
  /** Heading of the dialog, e.g. „Zum Start: Kramerrunde“. */
  title: string;
  /** Mode to start with, unless one was chosen before in this visit. */
  mode: NaviMode;
  /** Opened from the start page: the dialog takes the colours of the Farbwelt. */
  landing?: boolean;
}

const MARKUP = `
  <form method="dialog" class="navi-box">
    <header class="navi-head">
      <div><p class="navi-eyebrow">Mit Navi-App hinfahren</p><h2 id="navi-title"></h2></div>
      <button type="submit" class="navi-close" aria-label="Schließen">×</button>
    </header>
    <fieldset class="navi-mode">
      <legend class="visually-hidden">Unterwegs</legend>
      <label><input type="radio" name="navi-mode" value="bike" /><span>Mit dem Rad</span></label>
      <label><input type="radio" name="navi-mode" value="foot" /><span>Zu Fuß</span></label>
    </fieldset>
    <div class="navi-links" id="navi-links"></div>
    <div class="navi-copy">
      <span class="navi-coords" id="navi-coords"></span>
      <button type="button" class="navi-copy-button" id="navi-copy">Koordinaten kopieren</button>
    </div>
    <p class="navi-note">BergFuchs gibt nur das Ziel weiter, nicht deinen Standort. Den Weg rechnet die App, die du wählst.</p>
  </form>`;

let dialog: HTMLDialogElement | null = null;
let current: NaviRequest | null = null;
/** The mode chosen in this visit; not stored. */
let chosenMode: NaviMode | null = null;
let copyTimer = 0;

function part<T extends HTMLElement = HTMLElement>(selector: string): T {
  const node = dialog!.querySelector<T>(selector);
  if (!node) throw new Error(`Missing ${selector}`);
  return node;
}

function mode(): NaviMode {
  return chosenMode ?? current?.mode ?? 'bike';
}

function renderLinks(): void {
  if (!current) return;
  const userAgent = navigator.userAgent;
  const links = naviLinks(current.target, mode(), platformOf(userAgent), userAgent);
  part('#navi-links').replaceChildren(...links.map((link, index) => {
    const anchor = document.createElement('a');
    anchor.className = index === 0 ? 'navi-link primary' : 'navi-link';
    anchor.href = link.href;
    anchor.dataset.app = link.id;
    if (link.external) {
      anchor.target = '_blank';
      anchor.rel = 'noreferrer';
    }
    const copy = document.createElement('span');
    copy.className = 'navi-link-copy';
    const label = document.createElement('strong');
    label.textContent = link.label;
    const detail = document.createElement('small');
    detail.textContent = link.detail;
    copy.append(label, detail);
    const arrow = document.createElement('span');
    arrow.className = 'navi-link-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    anchor.append(copy, arrow);
    // The app opens; the dialog has done its job. Later, so the link is followed first.
    anchor.addEventListener('click', () => window.setTimeout(() => dialog?.close(), 300));
    return anchor;
  }));
}

async function copyCoordinates(): Promise<void> {
  if (!current) return;
  const text = coordinateText(current.target);
  const button = part<HTMLButtonElement>('#navi-copy');
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Kopiert ✓';
  } catch {
    // Without clipboard access: select the figures so they can be copied by hand.
    const range = document.createRange();
    range.selectNodeContents(part('#navi-coords'));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    button.textContent = 'Markiert, bitte kopieren';
  }
  window.clearTimeout(copyTimer);
  copyTimer = window.setTimeout(() => { button.textContent = 'Koordinaten kopieren'; }, 1800);
}

function create(): HTMLDialogElement {
  const node = document.createElement('dialog');
  node.className = 'navi-dialog';
  node.id = 'navi-dialog';
  node.setAttribute('aria-labelledby', 'navi-title');
  node.innerHTML = MARKUP;
  document.body.append(node);
  dialog = node;
  node.querySelectorAll<HTMLInputElement>('input[name="navi-mode"]').forEach((input) => {
    input.addEventListener('change', () => {
      if (!input.checked) return;
      chosenMode = input.value === 'foot' ? 'foot' : 'bike';
      renderLinks();
    });
  });
  part('#navi-copy').addEventListener('click', () => void copyCoordinates());
  // A tap beside the box closes it, as does the back button of the phone.
  node.addEventListener('click', (event) => { if (event.target === node) node.close(); });
  window.addEventListener('popstate', () => { if (node.open) node.close(); });
  return node;
}

export function openNavi(request: NaviRequest): void {
  const node = dialog ?? create();
  current = request;
  node.classList.toggle('is-landing', Boolean(request.landing));
  part('#navi-title').textContent = request.title;
  part('#navi-coords').textContent = coordinateText(request.target);
  part<HTMLButtonElement>('#navi-copy').textContent = 'Koordinaten kopieren';
  const value = mode();
  node.querySelectorAll<HTMLInputElement>('input[name="navi-mode"]').forEach((input) => { input.checked = input.value === value; });
  renderLinks();
  if (!node.open) node.showModal();
}
