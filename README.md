# 🖥️ endixendi.pl — Oficjalna Strona Internetowa

Witaj w oficjalnym repozytorium strony **[endixendi.pl](https://endixendi.pl)**. To moje osobiste miejsce w sieci, w którym gromadzę swoją twórczość, autorskie gry przeglądarkowe, poradniki oraz informacje o sprzęcie i projektach związanych z grami i technologią.

---

## 👨‍💻 O mnie
Tworzę treści wideo od 2014 roku, zaczynając od kultowej serii z MTA na YouTube. Moja pasja do gamingu oraz technologii łączy się z wykształceniem informatycznym, co pozwala mi samodzielnie rozwijać ten projekt i dzielić się wiedzą z odbiorcami. Chcę tworzyć miejsce, w którym pasja do gier łączy ludzi z Polski i ze świata.

---

## 🕹️ Zawartość strony

Strona używa czystego JavaScriptu do dynamicznego wstrzykiwania powtarzalnych elementów (menu i stopka), co ułatwia zarządzanie projektem.

### 🎮 Gry przeglądarkowe
* **Dino Game (`dino.html`)** — zręcznościowa gra inspirowana klasykiem z Chrome. Skacz i kucaj kwadratowym dinozaurem, zbieraj power-upy (magnes, spowolnienie czasu, podwójne punkty, tarcza), odblokowuj skórki kolejnymi progami rekordu i zdobywaj osiągnięcia. Pauza, statystyki na ekranie Game Over, pełne sterowanie dotykowe.
* **Tetris (`tetris.html`)** — neonowa wersja klasyka z Hold/Next, poziomami, T-spinami, combo i Back-to-Back. Pięć trybów (*Maraton*, *Sprint 40 linii*, *Ultra 2 min*, *Zen*, *Wyzwanie*), skórki klocków odblokowywane łączną liczbą linii, osiągnięcia oraz sterowanie klawiaturą i dotykiem (przyciski oraz gesty, z auto-powtarzaniem ruchu).
* **Shooter Game (`shooter.html`)** — kosmiczna strzelanka z systemem przegrzewania dział i paskiem zdrowia. Trzy poziomy trudności i trzy statki do wyboru, combo, power-upy, bossowie co 5. falę, osiągnięcia, pauza oraz ustawienia (wstrząsy ekranu, sterowanie myszką, czułość dotyku). Sterowanie dotykowe suwakiem i przyciskiem strzału.
* **Statki — Bitwa Morska (`battleship.html`)** — gra planszowa z komputerem na czterech poziomach (*Łatwy*, *Normalny*, *Trudny*, *Cheater*) i w trzech wariantach zasad (klasyczne, bez dodatkowego ruchu, salwa). Ręczne rozstawianie floty, wykrywanie zatopień, oznaczanie pól wokół zatopionych statków, statystyki i osiągnięcia.
* **Szachy (`chess.html`)** — partia z botem na trzech poziomach trudności (*Łatwy*, *Normalny*, *Trudny*). Pełne zasady: roszada, bicie w przelocie, promocja pionka, szach, mat, pat oraz remisy (powtórzenia, reguła 50 ruchów, brak materiału). Gra białymi, czarnymi lub losowo, cofanie ruchów, obracanie planszy, zapis partii, własne figury SVG, statystyki i osiągnięcia.
* **Warcaby (`checkers.html`)** — warcaby polskie 10×10 z botem na trzech poziomach trudności. Bicie obowiązkowe (także do tyłu), obowiązek bicia największej liczby figur, damka z dowolnej odległości, cofanie ruchów, podświetlanie figur z obowiązkiem bicia, statystyki i osiągnięcia.
* **PC Mode (`pc-mode.html`)** — symulator systemu Linux „GamingOS 3.0 Penguin Retro” działający w przeglądarce: ekran startowy (BIOS/GRUB/log jądra), logowanie i blokada ekranu, pulpit z przeciąganymi ikonami i dynamiczną tapetą, okna z przeciąganiem, zmianą rozmiaru i przyciąganiem do krawędzi, panel z menu Start, zasobnikiem (sieć, głośność, zasilanie, powiadomienia, kalendarz) i menu kontekstowymi. Aplikacje: Pliki (wirtualny system plików zapisywany w przeglądarce), Konsola (ok. 70 poleceń: `ls`, `cd`, `cat`, `grep`, `play`, `neofetch`, `systemctl`…), Notatnik, Kalkulator, Monitor systemu, Ustawienia (tapety, kolor akcentu, jasność, światło nocne, filtr CRT, dźwięk, sieć, zasilanie), przeglądarka „Cyber Netscape” (z zakładką i podstroną serwera Discord), **odtwarzacz muzyki** (z wizualizatorem), **odtwarzacz wideo** i **przeglądarka zdjęć**. Dostępne są też skróty do gier strony oraz easter eggi (fałszywy wirus, panika jądra).
  * **Multimedia:** odtwarzacze wczytują pliki systemowe strony (z folderów `~/Muzyka`, `~/Wideo`, `~/Obrazy`) oraz pliki z komputera użytkownika (przycisk „Otwórz pliki/folder” albo przeciągnięcie na pulpit). Pliki z komputera nie są nigdzie wysyłane ani zapisywane: istnieją tylko w pamięci karty do czasu zamknięcia lub odświeżenia strony.
  * **Kolejność utworów w odtwarzaczu:** najpierw pliki wczytane z komputera, potem dźwięki systemowe (`Dzwieki_systemowe`), efekty gier (`Efekty_gier`) i na końcu muzyka z gier (`Muzyka_z_gier`).
  * **Dodawanie nowego pliku do PC Mode:** dopisz wiersz `{ dir, name, url, sz }` do tablicy `SITE_MEDIA` w `assets/js/pc-fs.js` i **zwiększ `MEDIA_VER`**. Bez podbicia numeru przeglądarki, które już zapisały system plików, nie zobaczą nowych plików. Przeniesione lub usunięte pliki wpisz do `MOVED`, żeby zniknęły ze starych zapisów.
  * **Ograniczenie `file://`:** przy otwieraniu strony bezpośrednio z dysku (bez serwera) wizualizator odtwarzacza muzyki pokazuje animację zastępczą zamiast prawdziwego widma. Przeglądarka zwraca wtedy ciszę dla plików z `assets`, jeśli podpiąć je pod Web Audio. Na `https://endixendi.pl` i na `localhost` działa pełny wizualizator.

> **Wspólne moduły gier:** przycisk pełnego ekranu, ikona pauzy (rysowana w CSS) i lista osiągnięć mają wspólne style w `assets/css/games.css` (Dino, Tetris, Shooter), a obsługa trybu pełnoekranowego (Fullscreen API + fallback dla iOS) przez `assets/js/fullscreen.js` (wszystkie gry z przyciskiem pełnego ekranu, w tym Statki). Szachy i Warcaby współdzielą `assets/css/boardgames.css` (plansza, panel boczny, okna) i `assets/js/boardgames.js` (osiągnięcia, statystyki, dźwięki). Dźwięki tych gier nie są plikami: to krótkie tony generowane w przeglądarce (Web Audio API), więc nie wymagają źródeł ani licencji. Obie gry mają też przycisk pełnego ekranu (`fullscreen.js`). Przycisk **„Wyzeruj rekord i osiągnięcia”** znajduje się w sekcji Osiągnięcia każdej gry.

#### 📱 Układ na telefonach
Każda gra ma osobne reguły dla widoku zwykłego i pełnoekranowego, w pionie i w poziomie. Telefon w poziomie jest rozpoznawany po **niskiej wysokości ekranu** (`max-height` rzędu 600–620 px), a nie po szerokości, ponieważ współczesne telefony w poziomie często mają ponad 900 px szerokości. Planszę zawsze liczy się z dostępnej wysokości i szerokości okna (`dvh`), z zachowaniem proporcji.

#### 🏆 Osiągnięcia i reset postępu
Dino, Tetris, Shooter, Statki, Szachy i Warcaby mają taki sam wygląd listy osiągnięć (`#achievementsList`) i taki sam przycisk resetu (`#resetProgressBtn`). Reset usuwa rekordy, statystyki i osiągnięcia danej gry, a w Dino i Tetrisie przywraca też domyślną skórkę (ustawienia, takie jak głośność, tryb czy poziom trudności, zostają). Widok gry odświeża się od razu, bez przeładowania strony.

### 📱 Informacje i multimedia
* **Strona główna (`index.html`)** — sekcja „O mnie”, pełna specyfikacja PC i peryferiów, odnośniki do social mediów, najnowsze filmy z YouTube, skróty do partnerów.
* **Media (`media.html`)** — widget profilu Instagram (Behold) oraz playlista Spotify.
* **Narzędzia (`tools-all.html` / `tools-rec.html`)** — zestawienie programów do montażu, streamowania i grafiki (OBS, DaVinci Resolve, Photopea, Vectorpea) z wyszukiwarką, filtrami kategorii i osadzoną playlistą poradników.
* **Linux vs Windows (`linux.html`)** — porównanie systemów i polecane dystrybucje dla graczy.
* **Galeria (`gallery.html`)** — dynamicznie ładowana siatka zdjęć, podgląd kinowy z miniaturami i lightbox (strzałki, Escape).
* **Dokumenty prawne** — `polityka.html` (polityka prywatności) i `regulamin.html`.

---

## 🛠️ Architektura i technologie

Projekt stawia na szybkość i lekkość, bez frameworków (Vanilla Tech Stack):

* **HTML5** — semantyczna struktura, atrybuty ARIA, `lang="pl"`.
* **CSS3** — responsywny design z klasami pomocniczymi (`.mt-12`, `.muted`, …) i komponentami. Kolory sterowane zmiennymi CSS (`--accent`, `--accent-2`, `--danger`, `--on-accent`), dzięki czemu motywy (czerwony, zielony, niebieski, sezonowe) działają w całym serwisie. Wyjątek: symulator PC Mode ma własną, stałą paletę.
* **JavaScript (ES6+)** — gry na `<canvas>` (Dino, Tetris, Shooter) i w DOM (Statki), ładowanie menu i stopki przez `fetch()`, wspólny moduł pełnego ekranu, Audio API oraz bezpieczny wrapper `localStorage`. PC Mode składa się z trzech modułów ładowanych w kolejności `storage.js` → `pc-fs.js` → `pc-shell.js` → `pc-mode.js`.
* **Reklamy i prywatność** — linki partnerskie mają `rel="sponsored noopener"` i plakietkę „Reklama” (`promo-labels.css`), a filmy YouTube są osadzone przez `youtube-nocookie.com` (tryb rozszerzonej prywatności).
* **Dostępność** — `aria-expanded` w menu, obsługa klawiatury, `:focus-visible`, `prefers-reduced-motion`.

---

## 💾 Dane zapisywane w przeglądarce (LocalStorage)

Wszystko zostaje wyłącznie na urządzeniu użytkownika (szczegóły w `polityka.html`). Dane postępu w grach użytkownik może skasować przyciskiem „Wyzeruj rekord i osiągnięcia”:

| Klucz | Zawartość |
|---|---|
| `theme-cycle-index` | wybrany motyw kolorystyczny |
| `effects-disabled` | wyłączenie efektów sezonowych |
| `highScore`, `dinoStats`, `dinoAch`, `dinoSkin` | Dino: rekord, statystyki, osiągnięcia, skórka |
| `endixendi:tetris:highscore` | rekord Maratonu w Tetrisie |
| `endixendi:tetris:best:sprint` / `:ultra` / `:zen` / `:challenge` | najlepsze wyniki pozostałych trybów Tetrisa |
| `endixendi:tetris:stats`, `:ach`, `:skin`, `:mode` | Tetris: statystyki, osiągnięcia, skórka, ostatni tryb |
| `endixendi:shooter:highscore`, `:stats`, `:achievements`, `:settings` | Shooter: rekord, statystyki, osiągnięcia, ustawienia |
| `endixendi:battleship:stats`, `:ach` | Statki: statystyki i osiągnięcia |
| `endixendi:battleship:difficulty`, `:rules`, `:confirm` | Statki: ostatnio wybrany poziom, zasady i potwierdzanie strzału |
| `endixendi:chess:stats`, `:ach`, `:difficulty`, `:color`, `:volume` | Szachy: statystyki, osiągnięcia, poziom bota, kolor figur, głośność efektów |
| `endixendi:checkers:stats`, `:ach`, `:difficulty`, `:color`, `:volume` | Warcaby: statystyki, osiągnięcia, poziom bota, kolor figur, głośność efektów |
| `gamingOS_settings` | PC Mode: ustawienia systemu (tapeta, kolor akcentu, jasność, głośność, wyciszenie, efekty, sieci, układ klawiatury) |
| `gamingOS_fs` | PC Mode: wirtualny system plików (pliki i foldery utworzone w symulatorze, w tym notatki z Notatnika) |
| `gamingOS_hist` | PC Mode: historia poleceń konsoli (ostatnie 100) |
| `gamingOS_icons` | PC Mode: położenie ikon na pulpicie |
| `gamingOS_panic` | PC Mode: znacznik easter egga „panika jądra” (ekran awarii przy kolejnym uruchomieniu) |
| `gamingOS_note` | PC Mode: stary klucz Notatnika; jego treść jest jednorazowo przenoszona do pliku `~/Dokumenty/notatka.txt` |

---

## 📂 Struktura projektu

```text
├── assets/
│   ├── css/
│   │   ├── promo-labels.css  # Oznaczenie banerów partnerskich jako „Reklama” (index.html)
│   │   ├── battleship.css    # Style gry Statki
│   │   ├── boardgames.css    # Wspólne style gier planszowych (Szachy, Warcaby)
│   │   ├── checkers.css      # Style gry Warcaby
│   │   ├── chess.css         # Style gry Szachy
│   │   ├── dino.css          # Style gry Dino
│   │   ├── gallery.css       # Style galerii zdjęć
│   │   ├── games.css         # Wspólne style gier (przycisk pełnego ekranu, ikona pauzy, lista osiągnięć)
│   │   ├── linux.css         # Style strony Linux vs Windows
│   │   ├── pc-mode.css       # Style symulatora PC Mode
│   │   ├── shooter.css       # Style gry Shooter
│   │   ├── style.css         # Główny arkusz (zmienne, motywy, menu, stopka)
│   │   ├── tetris.css        # Style gry Tetris
│   │   └── tools.css         # Style stron narzędzi (tools-all, tools-rec)
│   ├── images/
│   │   ├── gallery/          # Zdjęcia galerii
│   │   ├── game/             # Ikony gier w PC Mode
│   │   ├── promos/           # Banery partnerów (strona główna)
│   │   ├── logo.png          # Awatar
│   │   ├── logo-dc.png       # Logo serwera Discord
│   │   ├── logo-kolo.png     # Awatar (wersja koło, favicon i loader)
│   │   └── qr-mobile.webp    # Kod QR dla urządzeń mobilnych
│   ├── js/
│   │   ├── battleship.js     # Logika gry i AI bota (Statki)
│   │   ├── boardgames.js     # Wspólne: osiągnięcia, statystyki, dźwięki gier planszowych
│   │   ├── checkers.js       # Silnik i interfejs Warcab (warcaby polskie 10x10)
│   │   ├── chess.js          # Silnik i interfejs Szachów
│   │   ├── dino.js           # Silnik gry Dino
│   │   ├── fullscreen.js     # Wspólna obsługa pełnego ekranu w grach
│   │   ├── gallery.js        # Siatka zdjęć, podgląd kinowy, lightbox
│   │   ├── pc-fs.js          # PC Mode: wirtualny system plików (zapis w localStorage, lista plików strony SITE_MEDIA)
│   │   ├── pc-mode.js        # PC Mode: interfejs systemu (okna, panel, aplikacje, odtwarzacze, ustawienia)
│   │   ├── pc-shell.js       # PC Mode: powłoka i polecenia konsoli
│   │   ├── script.js         # Wspólna logika: ładowanie menu/stopki, nawigacja, motywy, efekty sezonowe, panele
│   │   ├── shooter.js        # Silnik gry Shooter
│   │   ├── storage.js        # Bezpieczny wrapper localStorage + getJSON/setJSON (ładować jako pierwszy)
│   │   ├── tetris.js         # Silnik gry Tetris
│   │   └── tools.js          # Wyszukiwarka, filtr kategorii i licznik narzędzi
│   └── sounds/               # Efekty dźwiękowe i muzyka gier
│       ├── dino/ , global/ , shooter/ , statki/ , system/ , tetris/
│       #  global/ = efekty gier, system/ = dźwięki PC Mode, pozostałe = muzyka tła gier
│
├── 404.html                  # Własna strona błędu (GitHub Pages serwuje ją automatycznie)
├── battleship.html           # Gra Statki
├── checkers.html             # Gra Warcaby
├── chess.html                # Gra Szachy
├── CNAME                     # Własna domena dla GitHub Pages
├── dino.html                 # Gra Dino
├── footer.html               # Wspólna stopka (ładowana dynamicznie)
├── gallery.html              # Galeria
├── index.html                # Strona główna
├── LICENSE                   # Licencja (wszystkie prawa zastrzeżone)
├── linux.html                # Linux vs Windows
├── media.html                # Instagram i Spotify
├── menu.html                 # Wspólne menu (ładowane dynamicznie)
├── pc-mode.html              # Symulator systemu operacyjnego
├── polityka.html             # Polityka prywatności
├── regulamin.html            # Regulamin
├── robots.txt                # Reguły dla robotów (bez menu.html i footer.html)
├── shooter.html              # Gra Shooter
├── sitemap.xml               # Mapa strony dla wyszukiwarek
├── tetris.html               # Gra Tetris
├── tools-all.html            # Przydatne narzędzia
└── tools-rec.html            # Narzędzia do wideo i grafiki + poradniki YT
```

---

## ⚖️ Licencja i źródła zasobów

Kod, grafiki i teksty są własnością autora (patrz `LICENSE`). Zasoby zewnętrzne należą do ich twórców: muzyka i efekty z *Pixabay* oraz *YouTube Audio Library* (źródła podane na stronach gier), efekty systemowe PC Mode z *MyInstants* (linki w oknie „O systemie” symulatora), ikony dystrybucji Linuksa z *Wikimedia Commons*.

---

## 📺 Wspieraj moją twórczość!

Jeśli podoba Ci się to, co robię, zostaw suba na moim kanale YouTube!

👉 **[Kliknij tutaj, aby zasubskrybować kanał Endixendi](https://www.youtube.com/c/Endixendi?sub_confirmation=1)** 🚀