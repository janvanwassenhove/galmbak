# Galmbak

Zingen met score in de browser, op je eigen YouTube-video's. Werktitel.

## Starten

1. Installeer [Node.js](https://nodejs.org) 22 of nieuwer.
2. Windows: dubbelklik `start-windows.bat`. Mac of Linux: `./start-mac-linux.sh`.
3. Galmbak opent op http://localhost:5179. Gebruik Chrome of Edge.

## Op de tv

- **HDMI** heeft de minste vertraging en is de beste keuze.
- **Casten**: Chrome-menu → Casten → bron "Tabblad". Cast het tabblad en niet de YouTube-video zelf,
  anders zijn tekst en noten weg. De micro's blijven aan de pc.
- Ga daarna naar **Micro's** → **Meet automatisch** met micro 1 bij de tv-luidspreker.
- Zet de **drempel** net boven het geluid van de tv, anders zingt de tv mee voor punten.

## Meerdere micro's

Tot vier tegelijk: losse USB-micro's, SingStar-ontvangers (twee micro's op één stekker) of een mix. Open **Micro's** een
keer: alles wat aangesloten is, wordt vanzelf gekozen. Elke micro heeft een eigen drempel. Bij het kiezen van een nummer
bepaal je wie welke micro heeft. In Feest krijgt elke ploeg twee micro's als er vier zijn en elke ploeg minstens twee zangers heeft.

## Een nummer toevoegen

Plak een YouTube-link en klik **Zoek de tekst** (via LRCLIB). Met een tekst met timing kun je meteen zingen;
dan telt alleen het ritme. **Zing de melodie in** maakt er een volwaardig nummer van. Een UltraStar-`.txt`
plakken of een hele UltraStar-map kiezen werkt ook; daar zit de melodie al in.

Loopt de tekst voor of achter? Pijltje links of rechts tijdens het zingen. Dat wordt bewaard.

## Toetsen

Spatie: pauze. S: intro overslaan. ← →: tekst vroeger of later. Esc: stoppen.

## Goed om te weten

- Nummers en scores staan in deze browser op deze pc. Exporteer een nummer als UltraStar-bestand om het te bewaren.
- Sommige muzieklabels blokkeren afspelen buiten YouTube. Neem dan een karaoke- of lyricversie.
- `npm test` draait de tests van songformaat, toonherkenning, score en feestregels.
