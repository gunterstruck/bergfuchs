import { unzipSync } from 'fflate';
import { PhotoError } from './photos';

const MAX_ZIP_BYTES = 64 * 1024 * 1024;
const MAX_ENTRY_BYTES = 24 * 1024 * 1024;
const MAX_ENTRIES = 1_024;

export interface PhotoArchiveEntry {
  path: string;
  name: string;
}

export interface PhotoArchive {
  entries: readonly PhotoArchiveEntry[];
  oversized: number;
  read(entry: PhotoArchiveEntry): File;
}

/** List the JPEGs without inflating them. Read each original only when needed. */
export async function openPhotoArchive(archive: File): Promise<PhotoArchive> {
  if (archive.size > MAX_ZIP_BYTES) throw new PhotoError('Die ZIP-Datei darf höchstens 64 MB groß sein.');
  const bytes = new Uint8Array(await archive.arrayBuffer());
  const entries = new Map<string, PhotoArchiveEntry>();
  let count = 0;
  let oversized = 0;
  unzipSync(bytes, {
    filter: ({ name, size, originalSize }) => {
      count += 1;
      if (count > MAX_ENTRIES) throw new PhotoError('Die ZIP-Datei enthält zu viele Einträge.');
      if (!/\.jpe?g$/i.test(name) || /(^|[\\/])(__MACOSX[\\/]|\.)/.test(name)) return false;
      if (entries.has(name)) return false;
      if (Math.max(size, originalSize) > MAX_ENTRY_BYTES) {
        oversized += 1;
        return false;
      }
      entries.set(name, { path: name, name: name.split(/[\\/]/).at(-1)! });
      return false;
    },
  });
  if (!entries.size) {
    throw new PhotoError(oversized ? 'JPG-Dateien im ZIP dürfen höchstens 24 MB pro Foto groß sein.' : 'Die ZIP-Datei enthält keine JPG-Fotos.');
  }
  return {
    entries: [...entries.values()],
    oversized,
    read(entry) {
      let found = false;
      const contents = unzipSync(bytes, {
        filter: ({ name, size, originalSize }) => {
          if (found || name !== entry.path || Math.max(size, originalSize) > MAX_ENTRY_BYTES) return false;
          found = true;
          return true;
        },
      })[entry.path];
      if (!contents) throw new PhotoError(`„${entry.name}“ ließ sich nicht aus dem ZIP lesen.`);
      return new File([contents as BlobPart], entry.name, { type: 'image/jpeg' });
    },
  };
}
