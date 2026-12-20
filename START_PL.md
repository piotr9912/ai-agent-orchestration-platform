# Projekt 24 · Conductor

## Uruchomienie na Windows 11

1. Rozpakuj ZIP przez „Wyodrębnij wszystkie”. Wejdź do folderu ai-agent-orchestration-platform.
2. Kliknij dwukrotnie start_windows.bat. Potrzebujesz Pythona 3.12–3.14 i polecenia py. Przy pierwszym uruchomieniu aplikacja pobierze biblioteki.
3. Pozostaw terminal otwarty. Gdy przeglądarka nie otworzy się automatycznie, skopiuj z terminala adres http://127.0.0.1 z numerem portu.
4. Na początek pozostaw wyłączoną opcję „Autor i recenzent AI”. W tym trybie działają gotowe reguły i szablony.

## Pierwsze dochodzenie

1. Wybierz „Niedopłata i awaria”, kliknij „Utwórz sprawę”, potem „Uruchom do decyzji”.
2. Kwota faktury to 9 840 zł, a otrzymana wpłata to 8 000 zł. W R1 zobaczysz niedopłatę 1 840 zł. Błąd w R2 jest celowy.
3. Jeśli chcesz sprawdzić zapis stanu, zatrzymaj program przez Ctrl+C w terminalu, zamknij starą kartę i ponownie uruchom start_windows.bat.
4. Kliknij „Ponów i kontynuuj”. Program powtórzy kontrolę rachunku, wybierze zespół i przygotuje notatkę. Proces zatrzyma się przed decyzją.
5. Porównaj treść notatki z R1 i R2. Wpisz własne uzasadnienie i zatwierdź lub odrzuć notatkę. Program zapisze decyzję lokalnie.
6. Kliknij „Pobierz historię”. Otwórz plik JSON w VS Code i znajdź kolejne wartości phase. W tym przykładzie historia zawiera sześć wersji.

## Pozostałe scenariusze

Kliknij „Nowa sprawa”. Wypróbuj „Wspólny rachunek”, „Kwoty zgodne” i „Nadpłata”. Przyciskiem „Jeden etap” możesz śledzić pracę krok po kroku. W otwartej sprawie „Zmień dane lub tryb” pozwala poprawić dane i rozpocząć analizę od początku. Zakończone sprawy zachowują decyzję.

## Lokalna AI

Uruchom Ollamę z poprzednich projektów. Sprawdź modele w PowerShell poleceniem ollama list. Gdy brakuje modelu, wpisz ollama pull qwen2.5:3b. Instalator jest na https://ollama.com/download/windows.

Przy tworzeniu sprawy zaznacz „Autor i recenzent AI”. Model otrzyma ustalenia i nazwę zespołu, a przy recenzji również notatkę. Jeżeli recenzent zwróci CHECK, można odrzucić notatkę lub zmienić dane. Samo OK nie zastępuje Twojej weryfikacji.

Historia jest zapisywana bez szyfrowania w %USERPROFILE%\.conductor24\runs.sqlite. Używaj tylko danych fikcyjnych. Rejestr rachunków jest symulowany.

## Ćwiczenie z Pythona

Otwórz conductor/agents.py i odszukaj funkcję route. Przewidź, jaki priorytet otrzyma sprawa łącząca niedopłatę i wspólny rachunek. Sprawdź odpowiedź w aplikacji.

Po pierwszym uruchomieniu wykonaj poniższe polecenia w PowerShell w folderze projektu. Drugie wymaga działającej Ollamy i Qwen.

```powershell
.\.venv\Scripts\python.exe -m unittest -v
.\.venv\Scripts\python.exe -m tests.live
```
