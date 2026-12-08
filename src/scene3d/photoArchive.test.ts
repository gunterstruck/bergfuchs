import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { openPhotoArchive } from './photoArchive';

const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0, 0, 0xff, 0xd9);

describe('photo archives', () => {
  it('passes compressed and stored originals to the JPEG importer byte for byte', async () => {
    const bytes = zipSync({ 'DCIM/Foto.JPG': [jpeg, { level: 6 }], 'Brücke.jpeg': [jpeg, { level: 0 }], 'Hinweis.txt': new Uint8Array(4) });
    const archive = await openPhotoArchive(new File([bytes as BlobPart], 'Tour.zip'));
    expect(archive.entries.map((entry) => entry.name)).toEqual(['Foto.JPG', 'Brücke.jpeg']);
    for (const entry of archive.entries) expect(new Uint8Array(await archive.read(entry).arrayBuffer())).toEqual(jpeg);
  });

  it('keeps all eligible photos available for selection, including those beyond the first three', async () => {
    const fourth = Uint8Array.of(...jpeg, 4);
    const bytes = zipSync({ '__MACOSX/._Foto.jpg': jpeg, 'Foto.jpg': jpeg, 'A.jpg': jpeg, 'B.jpg': jpeg, 'C.jpg': fourth, 'Bild.png': new Uint8Array(4) });
    const archive = await openPhotoArchive(new File([bytes as BlobPart], 'Tour.zip'));
    expect(archive.entries.map((entry) => entry.name)).toEqual(['Foto.jpg', 'A.jpg', 'B.jpg', 'C.jpg']);
    expect(new Uint8Array(await archive.read(archive.entries[3]).arrayBuffer())).toEqual(fourth);
  });

  it('reports an archive without JPEG photos', async () => {
    const bytes = zipSync({ 'readme.txt': new Uint8Array(4) });
    await expect(openPhotoArchive(new File([bytes as BlobPart], 'Tour.zip'))).rejects.toThrow('Die ZIP-Datei enthält keine JPG-Fotos.');
  });
});
