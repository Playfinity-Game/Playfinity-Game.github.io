# Hangman – Daten- und Kategorienregeln

Die Hangman-Wortliste liegt in `data/hangmann-nouns.json`.

## Datenformat

Jeder Eintrag in `words` besteht aus:
- `word`: das zu erratende Wort
- `category`: der Kategoriename

## Allgemeine Regeln

- Mehrteilige Begriffe werden zusammengeschrieben.
- Keine Leerzeichen und keine Bindestriche in den Wörtern.
- Keine Satzzeichen oder sonstigen Trennzeichen.
- Deutsche Buchstaben einschließlich Ä, Ö, Ü und ß sind erlaubt.
- Neue Einträge dürfen keine bereits vorhandenen Wörter duplizieren.

## Sonderregel für die Kategorie „Weltmarken“

- Kategoriename exakt: `Weltmarken`.
- Erlaubt sind Buchstaben einschließlich Ä, Ö, Ü und ß.
- Keine Leerzeichen, Bindestriche, Zahlen oder Satz-/Sonderzeichen.
- Zusammengesetzte Marken- und Produktnamen werden ohne Trennzeichen geschrieben, zum Beispiel `CocaCola`, `McDonalds` oder `PlayStation`.

Vor dem Ergänzen neuer Wörter immer auf Duplikate prüfen und die bestehende JSON-Struktur beibehalten.
