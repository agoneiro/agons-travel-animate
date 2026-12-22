# Agon's Travel Animate

Aplikacja do tworzenia animowanych map z podróży. Po dodaniu kolejnych miejsc i wybraniu środków transportu powstaje film MP4, w którym kamera podąża za pojazdem po trasie. Aplikacja działa w przeglądarce i nie wymaga zakładania konta.

## Funkcje

- trasa po łuku geodezyjnym lub po drogach, z osobnym pojazdem na każdym odcinku
- licznik kilometrów i odwiedzonych państw oraz podświetlanie krajów na mapie
- dźwięki pojazdów i możliwość dodania własnej muzyki
- eksport do MP4 w rozdzielczości 720p, 1080p lub 4K
- zapis projektów w przeglądarce i w pliku JSON

## Nazwy państw i terytoriów

Nazwy państw i terytoriów zależnych opierają się na "Urzędowym wykazie nazw państw i terytoriów niesamodzielnych" wydanym przez Komisję Standaryzacji Nazw Geograficznych poza Granicami Rzeczypospolitej Polskiej (KSNG), wydanie VIII (2025). W liczniku terytorium zależne jest zaliczane do państwa, do którego należy, np. Gibraltar do Wielkiej Brytanii.

## Uruchomienie

Wymagany jest Node.js w wersji 18 lub nowszej.

```bash
npm install
npm run dev
```

Aplikacja będzie dostępna pod adresem http://localhost:5173. Eksport filmu wymaga przeglądarki Chrome lub Edge (od wersji 94) albo Safari (od wersji 16.4).

## Źródła danych

Mapy: OpenFreeMap, OpenStreetMap, OpenTopoMap i Esri. Wyszukiwanie miejsc: Nominatim i Photon. Trasy drogowe: OSRM i Valhalla. Są to publiczne serwery z własnymi regulaminami i limitami użycia.

## Licencja

[PolyForm Strict 1.0.0](LICENSE). Można bezpłatnie korzystać z aplikacji w celach niekomercyjnych. Licencja nie pozwala na jej rozpowszechnianie ani tworzenie na jej podstawie zmienionych wersji. Wiążący jest angielski tekst licencji.
