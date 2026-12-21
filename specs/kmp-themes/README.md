# kmp-themes — design handoff for the KMP 5" theme system

Start with `SPEC.md` (behaviour, schedule, sleep rules, theme file, acceptance checklist).
Then use `design/` as the visual source of truth.

## Contents

```
SPEC.md                      Theme system spec (authoritative for behaviour)
index.html                   Open in a browser: gallery of every picked screen
design/<theme>/<screen>-<mood>.html   Static 800×480 reference screen (plain HTML/CSS/SVG, exact px)
design/<theme>/<screen>-<mood>.png    Same screen rendered at 800×480
themes/<id>/theme.json       Theme tokens to ship on the device (/opt/kmp/themes/<id>/)
themes/fonts/                Bebas Neue, Inter, Fredoka (.woff2, SIL OFL) + fonts.css
```

## Screen map

| Theme | Screen | Day | Evening (19:00 → 07:00) | Sleep |
|---|---|---|---|---|
| `stade` (kmp-one) | Clock | `stade/clock-day` | `stade/clock-evening` | — |
| | Now Playing | `stade/nowplaying-day` | `stade/nowplaying-evening` | — |
| | Sleep | — | — | `stade/sleep-bright`, `stade/sleep-dark` |
| `eclair` (kmp-two) | Clock | `eclair/clock-day` | `eclair/clock-evening` | — |
| | Now Playing | `eclair/nowplaying-day` | _no mockup — day layout + evening tokens (SPEC §6)_ | — |
| | Sleep | — | — | `eclair/sleep-bright`, `eclair/sleep-dark` |

`sleep-bright` / `sleep-dark` show the two ends of the content-dim range (factor 1.0 and 0.3).

## How to read the reference HTML

- Each file is one self-contained 800×480 screen. Positions, sizes, colours and SVG paths are exact — port them, don't eyeball the PNG.
- Text in `[brackets]` (track title, artist) and the times/dates are sample data; wire them to real state.
- Elements with `data-slot="cover"` are the album-art slot.
- Decorations (pitch lines, sash, ball, bolts, hills, stars, moon) are inline SVG/CSS. In the app they belong to each theme's decoration component; the shared screen layout should not contain them.
- Fonts are referenced from `themes/fonts/fonts.css`; open the files from this folder so the relative path resolves.
