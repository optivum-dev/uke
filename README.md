# Panel Deweloperski – Urząd Komunikacji Elektronicznej (`login-uke-gov`)

Aplikacja webowa (HTML5, CSS3, JavaScript ES Modules) zintegrowana z **Firebase Firestore** (`uke-gov`), pełniąca rolę panelu logowania, rejestracji oraz zarządzania danymi telekomunikacyjnymi i informacyjnymi dla deweloperów, urzędników i administratorów.

## Funkcjonalności

### 1. Uwierzytelnianie, rejestracja i role użytkowników
* **Rejestracja konta** z wymaganym podaniem **imienia i nazwiska** (co najmniej dwa wyrazy), loginu, hasła oraz opcjonalnego 9-cyfrowego numeru telefonu (automatycznie dopisywanego do bazy numerów).
* **Pierwsze konto w systemie** otrzymuje automatycznie rolę **Administrator** i status potwierdzony; kolejne konta startują z rolą **Obywatel** oraz statusem oczekującym na potwierdzenie.
* **System ról i akceptacji kont**: obsługiwane role to `Administrator`, `Urzędnik` oraz `Obywatel`. Konta niepotwierdzone nie mogą się zalogować do czasu akceptacji przez Administratora lub Urzędnika.
* **Zarządzanie sesją**: wsparcie dla zapamiętywania logowania (`localStorage` / `sessionStorage`) oraz podglądu/ukrywania haseł.

### 2. Moduły panelu dewelopera
Po zalogowaniu użytkownik ma dostęp do 8 ekranów roboczych:
* **Baza z numerami (`phoneNumbers`)** – dodawanie, edycja i usuwanie 9-cyfrowych numerów telefonów wraz z operatorem (m.in. Polkomtel, Orange Polska, T-Mobile, P4, Netia, Premium Mobile, Vectra) oraz rodzajem sieci.
* **Lista kont w systemie (`developers`)** – podgląd kont, potwierdzanie/cofanie akceptacji kont, zmiana ról oraz edycja i usuwanie kont.
* **Plan numeracji w bazie (`numberingPlan`, `numberingPlanFiles`, `nrnp_numbers`)** – ręczne dodawanie i edycja prefiksów (w tym zakresów i zapisów nawiasowych, np. `211(4,5)`), filtrowanie wpisów oraz import plików `.json`, `.csv`, `.txt` i `.xml` (w tym plików `NRNP.xml` zapisywanych wsadowo w paczkach do 450 rekordów).
* **Tablice danych (`numberingTablesData`, `numberingTablesMeta`)** – import plików XML do wybranych tablic zagospodarowania numeracji UKE (m.in. PSTN, PLMN, MNC, NDSI, AUS, HESC, IN, NDS, ISPC, NSPC, VoIP, NRNP, M2M, ORVC) w trybie nadpisywania lub dopisywania rekordów.
* **Baza danych** – podgląd liczby rekordów w kolekcjach Firestore oraz selektywne czyszczenie wybranych zbiorów danych.
* **Statystyki** – zestawienie liczby rekordów dla poszczególnych operatorów z różnych źródeł bazy danych, interaktywny wybór operatorów na wykresie słupkowym (`<canvas>`) oraz tabela z udziałem procentowym.
* **Inf. kontaktowe (`contactInfo`)** – edycja i zapis danych kontaktowych oraz automatyczne ustalanie daty i autora ostatniej aktualizacji na podstawie kolekcji bazy.
* **Komunikaty (`announcements`)** – publikowanie, edycja i usuwanie komunikatów z wyborem priorytetu (`Informacyjny`, `Ważny`, `Pilny`) oraz czasu wygaśnięcia (bezterminowo lub automatycznie po określonej liczbie minut, godzin albo dni).

### 3. Dodatkowe elementy interfejsu
* **Nawigacja boczna i stopka** – skróty do podstron informacyjnych (`Polityka prywatności`, `Warunki korzystania`, `RODO`, `Kontakt`, `Komunikaty`, `Tablica numeracji`) oraz powrotu do wyszukiwarki.
* **Zarządzanie zgodami cookies** – baner informacyjny z wyborem zgód podstawowych, analitycznych lub niestandardowych zapisywanych w `localStorage`.

## Struktura i zależności
* `login-uke-gov_4.html` (lub `login-uke-gov.html`) – główny plik aplikacji z logiką modułową Firebase SDK v13.4.0 (`firebase/app`, `firebase/firestore`).
* `style.css` – arkusz stylów współdzielony z layoutem serwisu UKE.
* Zasoby graficzne: `logo-bip.png`, `logo-uke.png`, `apple-icon-114x114.png`.
