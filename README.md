# mITySing

Zingen met score in de browser, op je eigen YouTube-video's. Werktitel.

## Installeren

Haal `mITySing-Setup-….exe` van de [laatste release](https://github.com/janvanwassenhove/galmbak/releases/latest) en voer hem uit.
Windows waarschuwt omdat de installer niet ondertekend is: kies **Meer informatie** → **Toch uitvoeren**.
Daarna meldt mITySing zelf wanneer er een update is. Je nummers blijven bij een update staan.

## Op de tv

- **HDMI** heeft de minste vertraging en is de beste keuze. Het gewone venster volstaat.
- **Casten**: klik **Naar tv**. mITySing opent in Chrome met dezelfde nummers. Kies daar menu → Casten → bron "Tabblad".
  Cast niet de YouTube-video zelf, anders zijn tekst en noten weg. Laat het mITySing-venster open; de micro's blijven aan de pc.
- Ga daarna in dat Chrome-tabblad naar **Instellingen** → **Tv en geluid** → **Meet automatisch** met micro 1 bij de tv-luidspreker.
- Zet de **drempel** net boven het geluid van de tv, anders zingt de tv mee voor punten.

## Meerdere micro's

Tot vier tegelijk: losse USB-micro's, SingStar-ontvangers (twee micro's op één stekker) of een mix. Open **Instellingen** een
keer: alles wat aangesloten is, wordt vanzelf gekozen. Elke micro heeft een eigen drempel. Bij het kiezen van een nummer
bepaal je wie welke micro heeft. In Feest krijgt elke ploeg twee micro's als er vier zijn en elke ploeg minstens twee zangers heeft.

### Je stem door de boxen

Bij **Instellingen** → **Tv en geluid** zet je per micro het volume, met galm erbij. Bedoeld voor HDMI (tv in spelmodus) of boxen aan de pc, niet om te casten.
Standaard staat het uit. Piept het, dan dempt de app die micro even. Terwijl de app een melodie leert, blijft je stem uit de boxen weg.

## Een nummer toevoegen

Klik **Nummer toevoegen**, plak YouTube-links (één of veel) een link naar een afspeellijst of een lijst met titels (`Artiest - Titel`, één per regel), en klik **Voeg automatisch toe**. Mp3's en video's
van je pc kunnen ook, liefst met de naam `Artiest - Titel.mp3`. De app zoekt per nummer artiest, titel en lengte, en haalt de tekst bij LRCLIB.

- **Klaar**: artiest, titel en lengte kloppen. Meteen te zingen.
- **Nakijken**: waarschijnlijk juist, maar de naam of de lengte wijkt af. Probeer het en klik **Klopt**.
- **Niet gelukt**: geen tekst met timing, of de video mag niet buiten YouTube spelen. Met **Zelf doen** vul je het zelf aan.

Voor titels zonder link zoekt de app zelf een video als je eenmalig een gratis YouTube-zoeksleutel instelt; de stappen staan in de app.

### Melodie

Zonder melodie telt alleen het ritme. Er zijn drie wegen:

- **Automatisch** (experiment). Bij mp3's en video's van je pc gebeurt het bij het toevoegen. Bij YouTube luistert de app mee terwijl je het nummer de eerste
  keer zingt; vanaf de tweede keer tellen de tonen. De app bewaart alleen noten, geen geluid. Er blijven fouten in, en een karaokeversie zonder zang werkt niet.
- **Zing de melodie in** bij **Bewerk**: de beste zanger zingt het één keer voor. Juister.
- Een **UltraStar-bestand**: daar zit ze meestal al in.

### Origineel of karaoke

Bij **Bewerk** → **Karaokeversie** koppel je een tweede video of bestand zonder zang. Voor het zingen kies je dan **Origineel** of **Karaoke**; tekst en melodie
zijn dezelfde. De karaokeversie heeft een eigen verschuiving en toonhoogte. Bij een eigen stereobestand kan **Zet de zang zachter** ook zonder tweede bestand.

Een UltraStar-`.txt` plakken of een hele UltraStar-map kiezen werkt ook; daar zit de melodie al in.

Is er een clip, dan speelt die. Bij een mp3 krijg je een geanimeerde achtergrond. Per nummer kies je zelf bij **Bewerk** → **Achtergrond**.

**Tekst en video gelijkzetten gaat automatisch.** Een clip is vaak langer dan de albumversie waarop de tekst getimed is. Klik op het startscherm op **Zet alles
juist**: de app speelt je nummers stil af, hoort waar gezongen wordt en waar regels beginnen, en legt de tekst daarop. Heeft de clip een extra stuk, dan
schuift ze elk deel apart. Is ze niet helemaal zeker, dan krijgt het nummer "nakijken". Weet ze het niet, dan verandert ze niets.

Gemeten op 79 echte nummers die de app nooit eerder hoorde: bij 71 tot 75 staat de tekst juist als ze het hele nummer hoort.

Met de hand kan ook. Druk tijdens het zingen op **T** en daarna op spatie zodra
je het eerste woord van de getoonde regel hoort. Alles schuift mee en wordt bewaard. Loopt hij pas later uit elkaar, kies dan **Bewerk** → **Tekst en melodie** →
**Zet per regel gelijk**.

## Feest

Ploegen, rondes en een trommel met opdrachten. Bij **Nummermix** zing je vier nummers na elkaar, van elk ongeveer een halve minuut; de score is het gemiddelde.

## Nummers beheren

Vanaf vier nummers staat er een platenbak op het startscherm: blader met de pijltjes, door te slepen of met de knoppen. Met **Kies om te verwijderen** gooi je
er één of meer tegelijk weg, ook de ingebouwde voorbeelden.

## Toetsen

Esc of spatie: pauzemenu. T: tekst gelijkzetten. S: intro overslaan. ← →: tekst vroeger of later. De hele app werkt met alleen het toetsenbord.

## Toegankelijkheid

Bij **Instellingen** → **Spel en weergave** staan tekstgrootte (ook van de songtekst), hoog contrast en minder beweging. De app volgt ook de Windows-instelling
voor minder animatie. Elke speler heeft een kleur én een vorm.

## Goed om te weten

- Nummers en scores staan op deze pc in `%APPDATA%\mITySing\library`. Microkeuze en vertraging gelden per venster: de app en Chrome onthouden elk hun eigen instelling.
- Sommige muzieklabels blokkeren afspelen buiten YouTube. Neem dan een karaoke- of lyricversie.

## Ontwikkelen

`npm install`, dan `npm run dev` (browser), `npm run app` (app-venster) of `npm test`. Nummers staan dan in `data/`, of bij `npm run app`
in de map van de app. Elke push naar `main` bouwt en publiceert een release; verhoog in `package.json` alleen MAJOR.MINOR.

## Met dank aan

De zangherkenning is getraind met de opnames en woordtijden van [JamendoLyrics](https://github.com/f90/jamendolyrics) (Durand, Stoller, Ewert). Alleen de geleerde
getallen zitten in de app, geen muziek of teksten. Songteksten komen van [LRCLIB](https://lrclib.net).
