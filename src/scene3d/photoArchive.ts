import { unzipSync } from 'fflate';
import { PhotoError } from './photos';

const MAX_ZIP_BYTES = 64 * 1024 * 1024;
const MAX_ENTRY_BYTES = 24 * 1024 * 1024;
const MAX_ENTRIES = 1_024;

interface PhotoArchive {
  files: File[];
  skipped: number;
  oversized: number;
}

/** Read the original JPEG bytes in memory, including their EXIF metadata. */
export async function readPhotoArchive(archive: File, limit: number): Promise<PhotoArchive> {
  if (archive.size > MAX_ZIP_BYTES) throw new PhotoError('Die ZIP-Datei darf höchstens 64 MB groß sein.');
  let entries = 0;
  let selected = 0;
  let skipped = 0;
  let oversized = 0;
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()), {
    filter: ({ name, size, originalSize }) => {
      entries += 1;
      if (entries > MAX_ENTRIES) throw new PhotoError('Die ZIP-Datei enthält zu viele Einträge.');
      if (!/\.jpe?g$/i.test(name) || /(^|[\\/])(__MACOSX[\\/]|\.)/.test(name)) return false;
      if (Math.max(size, originalSize) > MAX_ENTRY_BYTES) {
        oversized += 1;
        return false;
      }
      if (selected === limit) {
        skipped += 1;
        return false;
      }
      selected += 1;
      return true;
    },
  });
  const files = Object.entries(contents).map(([path, bytes]) =>
    new File([bytes as BlobPart], path.split(/[\\/]/).at(-1)!, { type: 'image/jpeg' }),
  );
  if (!files.length) {
    throw new PhotoError(oversized ? 'JPG-Dateien im ZIP dürfen höchstens 24 MB pro Foto groß sein.' : 'Die ZIP-Datei enthält keine JPG-Fotos.');
  }
  return { files, skipped, oversized };
}
