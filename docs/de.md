# LG-NetCast-Fernseher

Steuert die **LG-Smart-TVs mit NetCast 3.0 oder 4.0** (Modelle 2012 bis 2014) aus Gladys, lokal
im Netzwerk: Ausschalten, Lautstärke, Stumm, Kanäle und alle Tasten der Fernbedienung. Kein Konto,
keine Cloud.

> **Ohne die Hardware entwickelt: Rückmeldungen willkommen.** Die Integration folgt dem Protokoll,
> wie die freien Clients es beschreiben (pylgnetcast, Home Assistant), und wurde nur gegen einen
> simulierten Fernseher getestet. Sag uns, wie sie sich mit deinem verhält:
> [github.com/guim31/gladys-lg-netcast/issues](https://github.com/guim31/gladys-lg-netcast/issues).

## Was du brauchst

- Einen LG-Fernseher mit **NetCast 3.0 oder 4.0** (Smart TVs 2012-2014: Serien LM, LA, LN…).
  Für einen LG-Fernseher mit **webOS** (die meisten Modelle ab 2014) installiere stattdessen die
  Integration **LG webOS**.
- Den Fernseher im selben Netzwerk wie Gladys, mit **fester IP-Adresse** (DHCP-Reservierung im
  Router).
- Den Fernseher während der Kopplung eingeschaltet.

## Einrichtung

1. Schalte den Fernseher ein, gib seine IP-Adresse unter **Fernseher 1: Adresse** ein und speichere.
2. Starte **Kopplungsschlüssel am Fernseher anzeigen**: ein Schlüssel (meist sechs Ziffern)
   erscheint auf dem Bildschirm.
3. Gib ihn unter **Fernseher 1: Kopplungsschlüssel** ein und speichere. Der Schlüssel ändert sich
   nicht: das geschieht einmal.
4. Starte **Verbindung testen** zur Kontrolle und füge den Fernseher dann im Reiter **Entdecken**
   hinzu.

Ein zweiter Fernseher kommt in die Felder **Fernseher 2**. **Aktualisierungsintervall** legt fest,
wie oft die Fernseher gelesen werden (standardmäßig 10 s). **Sprache der Funktionsnamen** wählt die
Namen der Funktionen beim Hinzufügen und die Sprache der Meldungen.

## Das Gerät jedes Fernsehers

| Funktion             | Wozu                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------- |
| Ein / Aus            | An, solange der Fernseher antwortet. Auf Aus schaltet ihn aus (Einschalten: siehe Grenzen). |
| Lautstärke           | Die Lautstärke (0 bis 100); beim Einstellen wird Lautstärke + oder − schrittweise gedrückt. |
| Lautstärke niedriger | Taste: einmal Lautstärke −.                                                                 |
| Lautstärke höher     | Taste: einmal Lautstärke +.                                                                 |
| Stumm                | Ob der Ton stumm ist; lässt sich schalten.                                                  |
| Kanal                | Die Nummer des Kanals auf dem Bildschirm; beim Einstellen wird umgeschaltet.                |
| Voriger Kanal        | Taste: voriger Kanal.                                                                       |
| Nächster Kanal       | Taste: nächster Kanal.                                                                      |
| Sendername           | Der Name des Kanals auf dem Bildschirm.                                                     |
| Eingang              | Der angezeigte Eingang: TV, HDMI1, AV…                                                      |

Der Fernseher wird vom Zeitgeber der Integration gelesen. Antwortet er nicht mehr, wird er als aus
angezeigt, mit dem Hinweis „nicht erreichbar“: im Standby schalten NetCast-Fernseher ihr Netzwerk
ab.

## Dashboard

- **LG-Fernbedienung**: der Zustand des Fernsehers, Kanal oder Eingang auf dem Bildschirm, die
  Lautstärke und die Tasten **Ausschalten**, **Lautstärke −**, **Lautstärke +** und **Stumm**. Jede
  Taste lässt sich in den Einstellungen des Widgets ausblenden.
- **LG-Tasten**: vier Tasten der Fernbedienung nach Wahl (standardmäßig Kanal −, Kanal +, Home und
  Zurück; Pfeile, OK, Farbtasten, Eingang…). „Keine“ blendet einen Platz aus. Setze zwei davon für
  ein volles Tastenfeld.

Beide zeigen den Namen, den du dem Fernseher in Gladys gegeben hast; lass die Fernseher-Einstellung
leer für den ersten.

## Szenen

Die Funktionen des Geräts funktionieren schon in Szenen: Fernseher ausschalten, Lautstärke
einstellen, stumm schalten, einen Kanal wählen, oder eine Szene starten, wenn der Fernseher
angeht (Ein / Aus wechselt auf an).

Die Aktion **Taste der LG-Fernbedienung drücken** sendet jede andere Taste (Home, OK, Pfeile,
Farbtasten, Eingang, TV-Guide…) an einen Fernseher, bis zu 20 Mal hintereinander, und gibt die
Zahl der gesendeten Tastendrücke an die folgenden Aktionen weiter.

Ideen: stumm schalten, wenn es klingelt; ausschalten, wenn alle weg sind; um 20 Uhr den
Nachrichtenkanal wählen.

## Fehlerbehebung

- **„Kopplung nötig“**: der Kopplungsschlüssel fehlt; starte **Kopplungsschlüssel am Fernseher
  anzeigen** bei eingeschaltetem Fernseher.
- **„Der Fernseher lehnt den Kopplungsschlüssel ab“**: zeige ihn erneut an und gib ihn genau so
  ein.
- **„Der Fernseher antwortet nicht“**: er ist aus oder seine Adresse hat sich geändert (richte
  eine DHCP-Reservierung ein). Prüfe, dass nichts den Port 8080 zwischen Gladys und dem Fernseher
  blockiert.
- **„Unerwartete Antwort“**: vermutlich kein NetCast-3.0/4.0-Modell (webOS oder NetCast 2.0 von
  2011).
- Die Lautstärke ändert sich langsam: diese Fernseher kennen keinen Befehl „Lautstärke setzen“,
  nur Lautstärke + und −, ein Druck alle 0,3 s (höchstens 50 Drücke pro Änderung).

## Grenzen

- **Kein Einschalten über das Netzwerk**: im Standby schalten NetCast-Fernseher ihr Netzwerk ab
  und ignorieren Wake-on-LAN. Schalte sie mit der Fernbedienung ein (oder mit einem
  Infrarot-Sender).
- Der Eingang ist nur lesbar: das Protokoll kann keinen zuverlässig wählen; die Taste **Eingang**
  schaltet sie durch.
- Der Kanalwechsel nutzt die Senderliste des Fernsehers; eine fehlende Nummer wird Ziffer für
  Ziffer getippt.
- NetCast-2.0-Fernseher (2011, Protokoll „HDCP“) und webOS-Fernseher werden nicht unterstützt.
- Ein Fernseher, dessen Firmware keine Kennung liefert, wird an seiner Adresse erkannt: halte sie fest.
- Nicht mit LG Electronics verbunden. LG und NetCast sind Marken von LG Electronics.
