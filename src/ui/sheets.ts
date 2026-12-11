import { KIND_ICON } from '../render/labels';
import type { TerrainSection } from '../terrain/terrainProfile';
import type { Peak, PoiKind } from '../types';
import { compassName, compassPoint, describeSight, formatDistance, formatNumber, KIND_NAME, mapUrl, wikipediaUrl } from './describe';
import { drawSection } from './sectionSvg';

const get = (id: string) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element;
};

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function externalLink(href: string, text: string): HTMLAnchorElement {
  const link = element('a', '', text);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noreferrer';
  return link;
}

export interface Sight {
  visible: boolean;
  clearance: number;
  elevation: number;
}

export interface InfoView {
  poi: Peak;
  bearing: number;
  distance: number;
  /** Ground height at your location; null without terrain data. */
  groundHeight: number | null;
  /** Visibility from your location: undefined while it is being checked, null if it cannot be checked. */
  sight?: Sight | null;
  /** Terrain section to the point: undefined while it is being computed, null if there is none. */
  section?: TerrainSection | null;
  isTarget: boolean;
  /** The point has a label in view, so it can serve as an alignment anchor. */
  canAlign: boolean;
}

export interface InfoHandlers {
  guide(): void;
  stopGuide(): void;
  align(): void;
  /** Opens „Mit Navi-App hinfahren“ for this point. */
  navi(): void;
  /** Own targets only. */
  rename(): void;
  remove(): void;
}

function sourceLine(poi: Peak): HTMLElement[] {
  const id = String(poi.id);
  const parts: HTMLElement[] = [element('span', '', 'Quelle: ')];
  if (id.startsWith('wd:')) parts.push(externalLink(`https://www.wikidata.org/wiki/${id.slice(3)}`, `Wikidata ${id.slice(3)}`), element('span', '', ' (CC0)'));
  else if (id.startsWith('osm:')) parts.push(externalLink(`https://www.openstreetmap.org/node/${id.slice(4)}`, 'OpenStreetMap'), element('span', '', ' (ODbL)'));
  else if (id.startsWith('local:')) parts.push(element('span', '', 'von Hand ergänzt'));
  else if (id.startsWith('own:')) parts.push(element('span', '', 'von dir angelegt, nur auf diesem Gerät gespeichert'));
  else parts.push(element('span', '', id));
  const height = ({ wikidata: 'Wikidata', osm: 'OpenStreetMap', dem: 'Geländemodell', 'dem+height': 'Geländemodell + Bauwerk' } as Record<string, string>)[poi.eleSource ?? ''];
  if (height) parts.push(element('span', '', ` · Höhe: ${height}`));
  return parts;
}

function noteText(poi: Peak, kind: PoiKind): string {
  const notes: string[] = poi.note ? [poi.note] : [];
  if (poi.source === 'own' && poi.created) {
    const date = new Date(poi.created);
    if (!Number.isNaN(date.getTime())) notes.push(`Dein eigenes Ziel, angelegt am ${date.toLocaleDateString('de-DE')}.`);
  }
  if ((kind === 'peak' || kind === 'hill') && poi.relief !== undefined && poi.relief >= 15) {
    notes.push(`Ragt ${formatNumber(poi.relief)} m über seine Umgebung (tiefster Punkt im Umkreis von 2 km).`);
  }
  if (poi.eleSource === 'dem+height') notes.push('Die Höhe gilt für die Spitze: Gelände plus Bauwerkshöhe.');
  else if (poi.eleSource === 'dem' && (kind === 'tower' || kind === 'building')) notes.push('Die Bauwerkshöhe ist unbekannt, angegeben ist das Gelände am Fuß.');
  else if (poi.eleSource === 'dem' && !poi.note) notes.push('Keine vermessene Höhe hinterlegt, der Wert stammt aus dem Geländemodell.');
  return notes.join(' ');
}

/** Fills the info sheet. Called again with the visibility and the terrain section once they are known. */
export function renderInfo(view: InfoView, handlers: InfoHandlers): void {
  const { poi, bearing, distance, groundHeight } = view;
  const kind = poi.kind ?? 'peak';
  get('info-kind').textContent = `${KIND_NAME[kind]} · im ${compassName(bearing)}`;
  get('info-title').textContent = poi.name;

  const facts: [string, string][] = [
    ['Höhe', `${formatNumber(poi.ele)} m`],
    ['Entfernung', formatDistance(distance)],
    ['Richtung', `${compassPoint(bearing)} · ${Math.round(bearing) % 360}°`],
  ];
  if (groundHeight !== null) {
    const diff = Math.round(poi.ele - groundHeight);
    facts.push(Math.abs(diff) < 5 ? ['Ggü. dir', 'gleich hoch'] : [diff > 0 ? 'Über dir' : 'Unter dir', `${formatNumber(Math.abs(diff))} m`]);
  }
  get('info-facts').replaceChildren(...facts.map(([term, value]) => {
    const item = element('div');
    item.append(element('dt', '', term), element('dd', '', value));
    return item;
  }));

  const sight = get('info-sight');
  if (view.sight === undefined) {
    sight.className = 'sight';
    sight.textContent = 'Prüfe die Sichtlinie …';
  } else if (view.sight === null) {
    sight.className = 'sight';
    sight.textContent = 'Ohne Höhendaten lässt sich die Sicht nicht prüfen.';
  } else {
    const described = describeSight(view.sight.visible, view.sight.clearance);
    sight.className = `sight ${described.level === 'hidden' ? 'blocked' : described.level}`;
    sight.textContent = described.text;
  }

  const figure = get('info-section').parentElement!;
  figure.hidden = view.section === null;
  const svg = get('info-section');
  if (view.section) {
    const drawing = drawSection(view.section);
    svg.innerHTML = drawing.markup;
    const scale = drawing.exaggeration >= 1.5 ? `Höhen ${formatNumber(drawing.exaggeration)}-fach überhöht` : 'maßstäblich';
    get('info-section-caption').textContent = `Geländeschnitt · ${scale}`;
    // The drawing lowers distant terrain by the earth's curvature; the labels give the true heights.
    get('info-section-left').textContent = `Du · ${formatNumber(groundHeight ?? view.section.observerHeight)} m`;
    get('info-section-right').textContent = `${formatNumber(poi.ele)} m`;
  } else if (view.section === undefined) {
    svg.innerHTML = '';
    get('info-section-caption').textContent = 'Geländeschnitt wird berechnet …';
    get('info-section-left').textContent = 'Du';
    get('info-section-right').textContent = '';
  }

  get('info-note').textContent = noteText(poi, kind);

  const actions: HTMLElement[] = [];
  const guide = element('button', 'primary-action', view.isTarget ? 'Zielführung beenden' : 'Hinführen');
  guide.type = 'button';
  guide.addEventListener('click', view.isTarget ? handlers.stopGuide : handlers.guide);
  actions.push(guide);
  const navi = element('button', '', 'Mit Navi-App');
  navi.type = 'button';
  navi.addEventListener('click', handlers.navi);
  actions.push(navi);
  if (view.canAlign) {
    const align = element('button', '', 'Im Bild ausrichten');
    align.type = 'button';
    align.addEventListener('click', handlers.align);
    actions.push(align);
  }
  if (poi.source === 'own') {
    const rename = element('button', '', 'Umbenennen');
    rename.type = 'button';
    rename.addEventListener('click', handlers.rename);
    const remove = element('button', 'danger-action', 'Löschen');
    remove.type = 'button';
    remove.addEventListener('click', handlers.remove);
    actions.push(rename, remove);
  }
  if (poi.wiki) actions.push(externalLink(wikipediaUrl(poi.wiki), 'Wikipedia ↗'));
  actions.push(externalLink(mapUrl(poi.lat, poi.lon), 'Karte ↗'));
  get('info-actions').replaceChildren(...actions);
  get('info-source').replaceChildren(...sourceLine(poi));
}

export interface ResultView {
  poi: Peak;
  distance: number;
  bearing: number;
  /** Visible from here (true), hidden (false) or not checked (undefined). */
  visible?: boolean;
}

export function renderResults(list: HTMLElement, results: ResultView[], onPick: (poi: Peak) => void): void {
  list.replaceChildren(...results.map((result) => {
    const kind = result.poi.kind ?? 'peak';
    const item = element('li');
    const button = element('button');
    button.type = 'button';
    button.dataset.id = String(result.poi.id);
    const main = element('span', 'result-main');
    const name = element('strong', '', result.poi.name);
    if (result.poi.source === 'own') {
      const star = element('span', 'result-own', '★');
      star.setAttribute('aria-label', 'eigenes Ziel');
      name.append(star);
    }
    main.append(
      name,
      element('small', '', `${KIND_NAME[kind]} · ${formatNumber(result.poi.ele)} m · ${formatDistance(result.distance)} ${compassPoint(result.bearing)}`),
    );
    const state = element('span', 'result-state');
    button.append(element('span', 'result-icon', KIND_ICON[kind]), main, state);
    button.addEventListener('click', () => onPick(result.poi));
    item.append(button);
    return item;
  }));
  results.forEach((result, index) => setResultVisibility(list, index, result.visible));
}

export function setResultVisibility(list: HTMLElement, index: number, visible: boolean | undefined): void {
  const state = list.children[index]?.querySelector<HTMLElement>('.result-state');
  if (!state) return;
  state.hidden = visible === undefined;
  state.className = `result-state ${visible ? 'visible' : 'covered'}`;
  state.textContent = visible ? 'sichtbar' : 'verdeckt';
}
