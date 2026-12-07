import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readPhotoArchive } from './photoArchive';

const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0, 0, 0xff, 0xd9);

describe('photo archives', () => {
  it('passes compressed and stored originals to the JPEG importer byte for byte', async () => {
    const bytes = zipSync({ 'DCIM/Foto.JPG': [jpeg, { level: 6 }], 'Brücke.jpeg': [jpeg, { level: 0 }], 'Hinweis.txt': new Uint8Array(4) });
    const { files, skipped } = await readPhotoArchive(new File([bytes as BlobPart], 'Tour.zip'), 3);
    expect(files.map((file) => file.name)).toEqual(['Foto.JPG', 'Brücke.jpeg']);
    expect(skipped).toBe(0);
    for (const file of files) expect(new Uint8Array(await file.arrayBuffer())).toEqual(jpeg);
  });

  it('uses the remaining photo slots and ignores hidden and non-JPEG entries', async () => {
    const bytes = zipSync({ '__MACOSX/._Foto.jpg': jpeg, 'Foto.jpg': jpeg, 'Andere.jpg': jpeg, 'Bild.png': new Uint8Array(4) });
    const { files, skipped } = await readPhotoArchive(new File([bytes as BlobPart], 'Tour.zip'), 1);
    expect(files.map((file) => file.name)).toEqual(['Foto.jpg']);
    expect(skipped).toBe(1);
  });

  it('reports an archive without JPEG photos', async () => {
    const bytes = zipSync({ 'readme.txt': new Uint8Array(4) });
    await expect(readPhotoArchive(new File([bytes as BlobPart], 'Tour.zip'), 3)).rejects.toThrow('Die ZIP-Datei enthält keine JPG-Fotos.');
  });
});
