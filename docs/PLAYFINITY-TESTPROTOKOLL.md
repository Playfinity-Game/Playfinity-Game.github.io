# Playfinity – Testprotokoll

**Zweck:** Zentrale Checkliste für den Funktionstest aller Playfinity-Spiele und der zugehörigen Stream-/Steuerungsfunktionen.  
**Stand:** 02.12.2026  
**Statuswerte:** ⬜ Nicht getestet · 🟡 Offen · 🟢 Funktioniert · 🔴 Fehler

> Testergebnisse sind Beobachtungen aus dem bisherigen Test. Ein Eintrag „Fehler“ bedeutet nicht automatisch, dass die Ursache bereits gefunden oder behoben ist.

## 1. Spiele

| Spiel | Status | Beobachtung / nächster Prüfschritt |
|---|---|---|
| FIVE-X | 🔴 Fehler | Neben der Eingabezeile „Dein Wort“ gibt es den Button „Raten“. Nach Eingabe und Absenden wird die Zeile geleert, aber das Wort offenbar nicht ins Spiel übernommen. Beim Öffnen des Spiels verschiebt sich auf Mobilgeräten manchmal die Tastatur vor das Eingabefeld. Prüfen: Submit-Handler, Übernahme des Wortes und mobile Fokus-/Keyboard-Position. |
| Wordfinity | 🔴 Fehler | Mobile Ansicht: Es sollte möglich sein, nach unten zu scrollen, um vorherige Wörter zu sehen. Zusätzlich wurde ein Fehler beim Absenden von Wörtern gemeldet: Im Eingabefeld steht das Wort vollständig, nach dem Absenden fehlen Buchstaben. Die Normalisierungs-Regex wurde am 02.12.2026 korrigiert (Commit `ecf7375`). Nach Veröffentlichung erneut testen. |
| Guessmoji | 🔴 Fehler | Mobile Ansicht: Beim Eingeben der Lösung kann das Gewinnfenster erscheinen. Verhalten reproduzieren und Gewinnfenster/Overlay auf Mobilgeräten prüfen. |
| Hangman | 🟢 Funktioniert | Bisher als funktionierend markiert. |
| Playdoku | ⬜ Nicht getestet | Vollständigen Spielablauf und vorhandene Elite-/Chat-Befehle sowie Effekte prüfen. |
| GuessWhat | 🔴 Fehler / Verbesserung | Gewünscht: sichtbarer Timer oben rechts, der anzeigt, wie viel Zeit noch verbleibt. Prüfen, ob bereits ein Timer existiert und ob er mobil gut sichtbar ist. |
| MegaSize | 🟡 Offen | Noch nicht freigegeben; Funktionstest steht aus. |
| Playfinity Millionär | 🔴 Klärung offen | Ablauf bei der Eingabe soll zuerst noch einmal besprochen werden, bevor Änderungen vorgenommen werden. |
| Last Chat Standing | 🟡 Offen | Funktionstest steht aus. Lobby, Mehrspielerablauf, Chat-Eingaben, Joker und Rundenwechsel prüfen. |

## 2. Plattform- und Integrationstests

| Bereich | Status | Prüfpunkte |
|---|---|---|
| Mobile Ansicht | ⬜ Nicht getestet | Layout, Scrollen, Eingabefelder, virtuelle Tastatur, Overlays und Gewinnfenster |
| Desktop | ⬜ Nicht getestet | Layout, Eingaben, Buttons und Spielabläufe |
| Stream-Ansicht | ⬜ Nicht getestet | Darstellung, Skalierung, Animationen und Statusanzeigen |
| Steuerung / Admin | ⬜ Nicht getestet | Starten, Stoppen, Rundenwechsel und administrative Aktionen |
| TikTok-LIVE-Chat | ⬜ Nicht getestet | Chat-Nachrichten, Kommandos, Benutzernamen und Sonderzeichen |
| Ranglisten / Punkte | ⬜ Nicht getestet | Punktevergabe, Aktualisierung und korrekte Zuordnung |
| Neustart / neue Runde | ⬜ Nicht getestet | Zurücksetzen des Spielzustands ohne alte Daten oder blockierte Eingaben |

## 3. Testregeln

1. Fehler zuerst reproduzieren und dokumentieren.
2. Wenn möglich, Gerät, Browser und Spielmodus notieren.
3. Pro Fehler nur gezielte Änderungen vornehmen.
4. Nach jeder Änderung den betroffenen Ablauf erneut testen.
5. Andere Spiele und Funktionen nicht nebenbei verändern.
6. Erst nach erfolgreichem Test den Status auf 🟢 Funktioniert setzen.

## 4. Fehlerbericht-Vorlage

- **Spiel / Bereich:**
- **Gerät / Browser:**
- **Spielmodus:**
- **Schritte zum Reproduzieren:**
- **Erwartetes Verhalten:**
- **Tatsächliches Verhalten:**
- **Screenshot / Video:**
- **Status:** Offen / In Prüfung / Behoben / Erneut getestet

## 5. Änderungsverlauf

| Datum | Änderung | Ergebnis |
|---|---|---|
| 02.12.2026 | Wordfinity: fehlerhaft escapte Leerzeichen-Regex korrigiert (Commit `ecf7375`) | Code auf GitHub `main` geprüft; Veröffentlichung und erneuter Live-Test stehen noch aus. |
