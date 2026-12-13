# Księgowość (Ewidencja przychodów, Ryczałt, ZUS, KSeF i JPK_EWP)

## Pierwsze kroki

Po zalogowaniu otwórz zakładkę **Profil podatnika** i zapisz NIP, imię, nazwisko, datę urodzenia, urząd skarbowy (kod `KodUrzedu`), status VAT, okres rozliczeniowy (miesięczny lub kwartalny) oraz stopę składki wypadkowej. Rodzaj ZUS ustawiasz niżej na tej samej stronie, w karcie **Okresy ZUS**.

## Okresy ZUS

Rodzaj składek ZUS zmienia się w czasie. Zwykle najpierw jest ulga na start, potem preferencyjny ZUS, a na końcu pełny ZUS albo Mały ZUS Plus. Każdy taki etap zapisz jako osobny okres w karcie **Okresy ZUS** w zakładce **Profil podatnika**.

- Okres ma rodzaj, datę początku i datę końca. Puste pole **Do** oznacza okres bezterminowy. Bezterminowy może być tylko ostatni okres.
- Przy każdym okresie zaznacz **Dobrowolne chorobowe**, jeśli w tym czasie opłacałeś składkę chorobową.
- Dla Małego ZUS Plus podaj miesięczną podstawę wymiaru składek w złotych.
- Przycisk **Zaproponuj okresy** wypełnia listę na podstawie daty rozpoczęcia działalności. Ulga na start trwa do końca szóstego pełnego miesiąca, preferencyjny ZUS przez kolejne 24 pełne miesiące, a potem zaczyna się pełny ZUS. Propozycję możesz poprawić przed zapisaniem.
- Okresy nie mogą na siebie nachodzić. Jeśli nachodzą, aplikacja nie zapisze listy i poda daty początku obu kolidujących okresów.

W każdym miesiącu objętym okresem składka zdrowotna jest należna w całości. Składki społeczne za niepełny miesiąc, na przykład miesiąc rozpoczęcia działalności, aplikacja liczy proporcjonalnie do liczby dni. Za miesiące poza okresami nie wylicza żadnych składek.

## Ewidencja przychodów

Zakładka **Ewidencja przychodów** prowadzi zapisy dla wybranego roku podatkowego zgodnie z rozporządzeniem Ministra Finansów i Gospodarki z 6 września 2025 r. (Dz.U. z 2025 r. poz. 1294).

- Każdą fakturę księguje się indywidualnie; fakturę z wieloma stawkami ryczałtu dodaj jako osobne wiersze z tym samym numerem dowodu i numerem KSeF.
- Faktury korygujące in minus wpisuj jako kwotę ujemną.
- Dla faktur w walucie obcej kliknij **NBP**, aby pobrać średni kurs z tabeli A z ostatniego dnia roboczego poprzedzającego datę uzyskania przychodu.
- Przycisk **Drukuj / PDF** pozwala zapisać czytelny wydruk ewidencji.

## Ryczałt i ZUS

Zakładka **Ryczałt i ZUS** wylicza miesięczne lub kwartalne zaliczki na ryczałt oraz należne składki ZUS (emerytalna, rentowa, chorobowa, wypadkowa, Fundusz Pracy i zdrowotna).

- Odliczenia w ryczałcie uwzględniają wyłącznie faktycznie zaksięgowane wpłaty ZUS (100% społecznych i 50% zdrowotnej, proporcjonalnie wg stawek z art. 11 ust. 3). Fundusz Pracy nie zmniejsza podatku.
- Kolumna **Okres ZUS** pokazuje rodzaj składek obowiązujący w danym miesiącu. Kreska oznacza miesiąc poza okresami ZUS.
- Kolumna **Saldo** to wpłaty zaksięgowane za dany miesiąc minus należne składki. Ujemne saldo oznacza niedopłatę, dodatnie nadpłatę.
- Karta **Rozliczenie składek ZUS** sumuje należne i zapłacone składki za cały rok i wymienia miesiące z niedopłatą. Każdy z nich wymaga dopłaty albo korekty deklaracji DRA.
- Przycisk **Wypełnij przelew** przy miesiącu objętym okresem ZUS uzupełnia formularz wpłaty wyliczonymi kwotami.
- Pasek postępu zdrowotnej pilnuje progów 60 000 zł i 300 000 zł oraz wylicza prognozowaną dopłatę roczną.

## Import faktur z KSeF 2.0

W zakładce **KSeF 2.0** wybierz środowisko (`TEST`, `DEMO` lub `PRODUKCJA`) i wklej token z Aplikacji Podatnika KSeF 2.0 z uprawnieniem `InvoiceRead`. Po pobraniu faktur sprzedażowych przypisz stawki ryczałtu i zaksięguj wybrane wiersze. Faktury już obecne w ewidencji są pomijane automatycznie.

## Eksport JPK_EWP(4)

W zakładce **Eksport JPK_EWP(4)** wybierz zakres dat i cel złożenia (`1` pierwsze złożenie, `2` korekta, `0` na żądanie), wygeneruj plik i kliknij **Pobierz plik XML**. Gotowy plik wgraj i podpisz w aplikacji **Klient JPK WEB**, a następnie przechowuj XML razem z UPO przez 5 lat.
