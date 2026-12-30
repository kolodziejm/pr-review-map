# Komentarze do linii kodu i linki do PR-ów

## Brief

> zauważyłem, ze komentarze w kodzie które zostawie (np oglądając full diffa) nie są zawarte w ostatecznym prompcie do wklejenia do fixów. powinniśmy to wspierać.
> i mieć ofc możliwość przejrzenia kodu - link kurde do poszczególnego PR przynajmniej

## Decyzje

- „komentarze w kodzie które zostawie (np oglądając full diffa)” mają trafić do „ostatecznego promptu do wklejenia do fixów”.
- „możliwość przejrzenia kodu” obejmuje „link […] do poszczególnego PR”.

- „copy entire review raczej”. Wybrana akcja to „My review → Copy entire review”.
- „powinniśmy móc zobaczyć te komentarze moje w podsumowaniu review i móc usuwać/edytować”.
- Link do właściwego PR-a ma być „tam gdzie #NR_PR”.

## Zakres potwierdzony w rozmowie

- W podsumowaniu widać zapisane komentarze do linii z widoku prowadzonego oraz pełnego diffa, również gdy nie wybrano żadnego findingu.
- Przy komentarzu pozostaje informacja, którego PR-a, pliku, strony zmiany i linii dotyczy. Po edycji lub usunięciu komentarza zmiana jest widoczna w podsumowaniu, diffie i kopiowanym tekście.
- Numer PR-a prowadzi do tego PR-a, gdy adres można ustalić. Mapa samej gałęzi może nie mieć powiązanego PR-a.

## Założenia do potwierdzenia

Brak dodatkowych decyzji produktowych.

## Poza zakresem

- „Copy agent instructions” zachowuje dotychczasowe działanie.
- Prywatne notatki pozostają prywatne. Kopiowanie nie publikuje komentarzy na GitHubie.

## Zmiany

- 2026-12-30 — „copy entire review raczej. chociaż powinniśmy móc zobaczyć te komentarze moje w podsumowaniu review i móc usuwać/edytować”
- 2026-12-30 — „tam gdzie #NR_PR”
