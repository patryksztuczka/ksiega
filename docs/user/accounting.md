# Księgowość (Ewidencja przychodów, Ryczałt, ZUS, KSeF i JPK_EWP)

## Pierwsze kroki

Po zalogowaniu otwórz zakładkę **Profil podatnika** i zapisz NIP, imię, nazwisko, datę urodzenia, urząd skarbowy (kod `KodUrzedu`), status VAT, okres rozliczeniowy (miesięczny lub kwartalny) oraz rodzaj ZUS.

## Ewidencja przychodów

Zakładka **Ewidencja przychodów** prowadzi zapisy dla wybranego roku podatkowego zgodnie z rozporządzeniem Ministra Finansów i Gospodarki z 6 września 2025 r. (Dz.U. z 2025 r. poz. 1294).

- Każdą fakturę księguje się indywidualnie; fakturę z wieloma stawkami ryczałtu dodaj jako osobne wiersze z tym samym numerem dowodu i numerem KSeF.
- Faktury korygujące in minus wpisuj jako kwotę ujemną.
- Dla faktur w walucie obcej kliknij **NBP**, aby pobrać średni kurs z tabeli A z ostatniego dnia roboczego poprzedzającego datę uzyskania przychodu.
- Przycisk **Drukuj / PDF** pozwala zapisać czytelny wydruk ewidencji.

## Ryczałt i ZUS

Zakładka **Ryczałt i ZUS** wylicza miesięczne lub kwartalne zaliczki na ryczałt oraz należne składki ZUS (emerytalna, rentowa, chorobowa, wypadkowa, Fundusz Pracy i zdrowotna).

- Odliczenia w ryczałcie uwzględniają wyłącznie faktycznie zaksięgowane wpłaty ZUS (100% społecznych i 50% zdrowotnej, proporcjonalnie wg stawek z art. 11 ust. 3). Fundusz Pracy nie zmniejsza podatku.
- Przycisk **Wypełnij przelew** przy dowolnym miesiącu ZUS uzupełnia formularz wpłaty wyliczonymi kwotami.
- Pasek postępu zdrowotnej pilnuje progów 60 000 zł i 300 000 zł oraz wylicza prognozowaną dopłatę roczną.

## Import faktur z KSeF 2.0

W zakładce **KSeF 2.0** wybierz środowisko (`TEST`, `DEMO` lub `PRODUKCJA`) i wklej token z Aplikacji Podatnika KSeF 2.0 z uprawnieniem `InvoiceRead`. Po pobraniu faktur sprzedażowych przypisz stawki ryczałtu i zaksięguj wybrane wiersze. Faktury już obecne w ewidencji są pomijane automatycznie.

## Eksport JPK_EWP(4)

W zakładce **Eksport JPK_EWP(4)** wybierz zakres dat i cel złożenia (`1` pierwsze złożenie, `2` korekta, `0` na żądanie), wygeneruj plik i kliknij **Pobierz plik XML**. Gotowy plik wgraj i podpisz w aplikacji **Klient JPK WEB**, a następnie przechowuj XML razem z UPO przez 5 lat.
