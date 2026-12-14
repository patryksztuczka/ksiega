# Księgowość (Ewidencja przychodów, Ryczałt, ZUS, KSeF i JPK_EWP)

## Pierwsze kroki

Po zalogowaniu otwórz zakładkę **Profil** i podaj NIP, imię, nazwisko, datę urodzenia i urząd skarbowy. Niżej wpisujesz dane firmy i rachunki bankowe na faktury oraz ustawiasz status VAT, rozliczanie ryczałtu (miesięcznie lub kwartalnie), stopę składki wypadkowej i sposób liczenia składki zdrowotnej. Rodzaj składek ZUS ustawiasz na dole tej samej strony, w sekcji **Tytuły ubezpieczenia ZUS**.

Profil nie ma przycisku zapisu. Każda zmiana zapisuje się sama, a pasek na dole ekranu pokazuje **Zapisywanie…** i **Zapisano**.

- Nowy profil zapisze się, gdy podasz NIP, imię, nazwisko, datę urodzenia i urząd skarbowy.
- Błędna wartość, na przykład NIP z dziewięcioma cyframi, nie trafia do profilu. Pasek pokazuje wtedy **Niezapisane** i nazwę pola do poprawienia, a **Pokaż** przenosi do tego pola. Do czasu poprawki obowiązuje ostatnia zapisana wersja profilu.
- Jeśli zapis się nie uda, pasek zmienia kolor na czerwony. Kliknij **Spróbuj ponownie**.

W sekcji **Działalność** wpisujesz dane z wpisu w CEIDG: nazwę firmy, adres i kody PKD.

- **Nazwa firmy** i adres trafiają na faktury jako dane sprzedawcy. Jeśli zostawisz nazwę pustą, na fakturze będzie imię i nazwisko.
- Adres podajesz w całości albo wcale: ulica z numerem, kod pocztowy i miejscowość. Kod pocztowy możesz wpisać jako `00-950` albo `00950`.
- Podaj jeden główny kod PKD i do 100 pozostałych. Kod możesz wpisać jako `62.01.Z` albo `6201Z`. Każdy z pozostałych kodów zatwierdzasz klawiszem Enter albo przecinkiem, a całą listę możesz wkleić naraz.

W sekcji **Rachunki bankowe** dodajesz rachunki, na które płacą klienci. Numer rachunku trafia na fakturę wystawioną w jego walucie.

- **Dodaj rachunek** dodaje pusty rachunek w pierwszej wolnej walucie. Każda waluta może mieć jeden rachunek.
- Numer wpisz jako 26 cyfr albo IBAN, ze spacjami lub bez. Aplikacja sprawdza sumę kontrolną i nie zapisze numeru z pomyłką.
- Kod SWIFT/BIC i nazwa banku są opcjonalne. SWIFT podaj, jeśli płacą Ci klienci z zagranicy.
- Dopóki nowy rachunek nie ma poprawnego numeru, profil się nie zapisuje. Wpisz numer albo usuń rachunek.

Jeśli wyłączysz **Czynny podatnik VAT**, wybierz **Podstawę zwolnienia z VAT**. Trafia ona na każdą fakturę.

- **Art. 113 ust. 1** wybierz, gdy Twoja sprzedaż nie przekracza 240 000 zł w roku.
- **Art. 113 ust. 9** wybierz, gdy zacząłeś działalność w trakcie roku. Limit liczysz wtedy proporcjonalnie do pozostałych dni.

## Pulpit

Po zalogowaniu trafiasz na **Pulpit**. Pokazuje przychód, należny ryczałt i wpłacony ZUS w wybranym roku, przychód w kolejnych miesiącach oraz aktywny próg składki zdrowotnej.

- Rok podatkowy zmieniasz w prawym górnym rogu strony. Wybór obowiązuje we wszystkich zakładkach.
- Datę wpisujesz z klawiatury jako `dd.mm.rrrr` albo wybierasz z kalendarza obok pola.
- **Terminy płatności** wymieniają nieopłacone składki ZUS i zaliczki na ryczałt, których termin jeszcze nie minął, od najstarszej. Składka ZUS po terminie jest oznaczona na czerwono.
- Aplikacja nie zapisuje wpłat ryczałtu, więc zaliczka znika z listy w dniu po terminie, niezależnie od tego, czy ją zapłaciłeś.
- **Dodaj wpis** otwiera formularz nowego wpisu w ewidencji.

## Tytuły ubezpieczenia ZUS

Tytuł ubezpieczenia mówi, na jakich zasadach opłacasz składki ZUS, i zmienia się w czasie. Zwykle najpierw jest ulga na start, potem preferencyjny ZUS, a na końcu pełny ZUS albo Mały ZUS Plus. Każdy taki etap zapisz jako osobny okres w sekcji **Tytuły ubezpieczenia ZUS** w zakładce **Profil**. Sekcja pokazuje okresy na osi czasu z zaznaczonym dzisiejszym dniem. Listę zmieniasz po kliknięciu **Edytuj**, a przy pierwszym ustawieniu **Ustaw tytuły ubezpieczenia**. Ta lista zapisuje się przyciskiem **Zapisz tytuły ubezpieczenia**, a nie sama.

- Okres ma tytuł ubezpieczenia, datę początku i datę końca. Puste pole **Do** oznacza okres bezterminowy. Bezterminowy może być tylko ostatni okres.
- Przy każdym okresie zaznacz **Dobrowolne chorobowe**, jeśli w tym czasie opłacałeś składkę chorobową.
- Dla Małego ZUS Plus podaj miesięczną podstawę wymiaru składek w złotych.
- **Ułóż od daty rozpoczęcia**, a potem **Zaproponuj okresy**, wypełnia listę na podstawie daty rozpoczęcia działalności. Ulga na start trwa do końca szóstego pełnego miesiąca, preferencyjny ZUS przez kolejne 24 pełne miesiące, a potem zaczyna się pełny ZUS. Propozycję możesz poprawić przed zapisaniem.
- Okresy nie mogą na siebie nachodzić. Jeśli nachodzą, aplikacja nie zapisze listy i poda daty początku obu kolidujących okresów.

W każdym miesiącu objętym okresem składka zdrowotna jest należna w całości. Składki społeczne za niepełny miesiąc, na przykład miesiąc rozpoczęcia działalności, aplikacja liczy proporcjonalnie do liczby dni. Za miesiące poza okresami nie wylicza żadnych składek.

## Ewidencja przychodów

Zakładka **Ewidencja** prowadzi zapisy dla wybranego roku podatkowego zgodnie z rozporządzeniem Ministra Finansów i Gospodarki z 6 września 2025 r. (Dz.U. z 2025 r. poz. 1294).

- **Nowy wpis** otwiera formularz. Zaznacz **Dodaj kolejny wpis**, jeśli chcesz wprowadzić kilka wierszy pod rząd.
- Każdą fakturę księguje się indywidualnie; fakturę z wieloma stawkami ryczałtu dodaj jako osobne wiersze z tym samym numerem dowodu i numerem KSeF.
- Faktury korygujące in minus wpisuj jako kwotę ujemną.
- Dla faktur w walucie obcej kliknij **NBP**, aby pobrać średni kurs z tabeli A z ostatniego dnia roboczego poprzedzającego datę uzyskania przychodu.
- Pole wyszukiwania zawęża listę po numerze dowodu, numerze KSeF, identyfikatorze kontrahenta i uwagach. Wiersz **Razem** sumuje tylko widoczne wpisy.
- Usunięcie wpisu wymaga potwierdzenia i jest nieodwracalne.
- Przycisk **Drukuj / PDF** pozwala zapisać czytelny wydruk ewidencji.

## Ryczałt i ZUS

Zakładka **Ryczałt i ZUS** wylicza miesięczne lub kwartalne zaliczki na ryczałt oraz należne składki ZUS (emerytalna, rentowa, chorobowa, wypadkowa, Fundusz Pracy i zdrowotna). Ma trzy widoki: **Zaliczki na ryczałt**, **Składki ZUS** i **Wpłaty ZUS**.

- Odliczenia w ryczałcie uwzględniają wyłącznie faktycznie zaksięgowane wpłaty ZUS (100% społecznych i 50% zdrowotnej, proporcjonalnie wg stawek z art. 11 ust. 3). Fundusz Pracy nie zmniejsza podatku.
- Kolumna **Tytuł ubezpieczenia** pokazuje rodzaj składek obowiązujący w danym miesiącu. Kreska oznacza miesiąc bez tytułu ubezpieczenia.
- Kolumna **Status** mówi, czy miesiąc jest opłacony, do zapłaty, czy po terminie.
- Kolumna **Saldo** to wpłaty zaksięgowane za dany miesiąc minus należne składki. Ujemne saldo oznacza niedopłatę, dodatnie nadpłatę.
- Karta **Rozliczenie składek ZUS** sumuje należne i zapłacone składki za cały rok i wymienia miesiące z niedopłatą. Każdy z nich wymaga dopłaty albo korekty deklaracji DRA.
- Przycisk **Zaksięguj wpłatę** przy miesiącu objętym tytułem ubezpieczenia otwiera formularz wpłaty z wyliczonymi kwotami. Popraw je, jeśli przelew był na inną kwotę.
- Widok **Wpłaty ZUS** pokazuje zaksięgowane przelewy. Usunięcie wpłaty wymaga potwierdzenia.
- Pasek postępu zdrowotnej pilnuje progów 60 000 zł i 300 000 zł oraz wylicza prognozowaną dopłatę roczną.

## Import faktur z KSeF 2.0

W zakładce **KSeF** kliknij **Połącz z KSeF**, wybierz środowisko (testowe, demo lub produkcja) i wklej token z Aplikacji Podatnika KSeF 2.0 z uprawnieniem `InvoiceRead`. Potem wybierz zakres dat i pobierz faktury. Po pobraniu faktur sprzedażowych przypisz stawki ryczałtu i zaksięguj wybrane wiersze. Nowe faktury są zaznaczone od razu, a pasek pod listą pokazuje ich liczbę i sumę. Faktury już obecne w ewidencji są pomijane automatycznie.

Ustawienia połączenia otwiera przycisk **KSeF połączony** obok wyboru roku. Tam zmienisz zapisany token, a **Usuń token** wyłącza import do czasu zapisania nowego.

## Eksport JPK_EWP(4)

W zakładce **JPK** wybierz zakres dat (cały rok, kwartał albo własne daty) i cel złożenia (`1` pierwsze złożenie, `2` korekta, `0` na żądanie), wygeneruj plik i kliknij **Pobierz plik XML**. Gotowy plik wgraj i podpisz w aplikacji **Klient JPK WEB**, a następnie przechowuj XML razem z UPO przez 5 lat.
