# Thorsten: die Stimme im Film und bei den Ansagen auf der Tour

Die MP3-Dateien unter `public/audio/thorsten/` (alle Filme, Sätze aus `src/film/lines.ts`, je Film eine Gruppe in `FILM_LINE_SETS`) und `public/audio/kurs/` (Ansagen beim Folgen einer Tour, Sätze aus `src/tour/courseLines.ts`) sind künstlich erzeugte Sprachaufnahmen fester Sätze.
Sie wurden lokal mit Piper (`piper-tts` 1.3.0) und dem Modell `de_DE-thorsten-high` erzeugt.

- Einstellungen: length_scale 1.04, sentence_silence 0.3, Lautheit auf −16 LUFS angeglichen
- Format: MP3 mono, 22 050 Hz, 64 kbit/s

Stimme: **Thorsten Müller / Thorsten-Voice**. Das Projekt stellt seine Sprachdaten unter CC0 1.0 bereit:

- [Projekt und Lizenz](https://github.com/thorstenMueller/Thorsten-Voice)
- [Aufnahmen](https://www.thorsten-voice.de/en/about/recordings/)
- [Piper-Modellkarte](https://huggingface.co/rhasspy/piper-voices/blob/v1.0.0/de/de_DE/thorsten/high/MODEL_CARD)

Verwendetes Modell, SHA-256:

- `de_DE-thorsten-high.onnx`: `9df1c43c61149ef9b39e618e2b861fbe41e1fcea9390b2dac62e8761573ea4f1`
- `de_DE-thorsten-high.onnx.json`: `6de734444e4c3f9e33b7ebe2746dbc19b71e85f613e79c65acf623200b99a76a`

Piper und das Modell werden nicht an App-Nutzer ausgeliefert. Die App ruft keinen Sprachdienst auf, sie lädt nur die fertigen MP3-Dateien vom eigenen Server.

## Neu erzeugen

```sh
python3 -m venv .piper && .piper/bin/pip install piper-tts==1.3.0
base=https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/high/de_DE-thorsten-high.onnx
curl -fsSLo thorsten.onnx "$base" && curl -fsSLo thorsten.onnx.json "$base.json"
sha256sum thorsten.onnx thorsten.onnx.json   # mit den Werten oben vergleichen
PIPER_PYTHON=.piper/bin/python PIPER_MODEL=thorsten.onnx node scripts/build_speech.mjs
```

Der Generator nimmt alle Sätze aus `src/film/lines.ts` und `src/tour/courseLines.ts`, jede Gruppe in ihren eigenen Ordner mit eigener `index.json` und einer stillen `ready.mp3`. Vorhandene Aufnahmen bleiben, `FORCE=1` erzeugt alle neu, nicht mehr gebrauchte werden gelöscht. Die Tests `src/film/lines.test.ts` und `src/tour/course.test.ts` melden Sätze ohne Aufnahme.
