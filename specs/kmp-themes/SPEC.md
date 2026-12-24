# KMP 5" — Theme System Spec

_Claude Code implementation handoff · December 2026_
_Visual reference: `design/` in this bundle (see README.md). Original canvas: https://claude.ai/artifact/4gi5EGBgnFoQ7j9o4pJczf_

## 1. Scope

Two KMP 5" units (Waveshare 5" DSI, **800×480**), one image:

| Device | Theme id | Look |
|---|---|---|
| `kmp-one` | `stade` | Football — blue / red / white, diagonal red+white sash accent |
| `kmp-two` | `eclair` | Adventure — yellow / red / black outlines, lightning bolts, hills; starry night |

Three screens per theme: **Clock**, **Now Playing**, **Sleep**. Two moods: **Day** and **Evening**. Sleep is a screen state, not a mood.

## 2. Principles

- **Same image on every unit.** No source file branches on a unit's name. The theme is a runtime setting, like the hostname (hardware spec §11 provisioning).
- **Theme = tokens + a decoration layer.** Colours, fonts, copy live in `theme.json`. Each theme registers one React decoration component (SVG backgrounds: pitch lines, sash, hills, stars, moon). Layout of the three screens is shared code.
- **Offline-first.** Fonts are bundled as local `.woff2` (Bebas Neue, Inter, Fredoka — SIL OFL), provided in `themes/fonts/`. No CDN at runtime.
- **Hardware stays in the backend path.** Theme/mood changes reach the UI over the existing WebSocket; the React UI never polls hardware.

## 3. Mood schedule

| Time | Mood |
|---|---|
| 07:00 → 19:00 | `day` |
| 19:00 → 07:00 | `evening` |

- Both times are per-device settings (`schedule.eveningAt = "19:00"`, `schedule.dayAt = "07:00"`), editable from the parent portal. Day returns at a fixed 07:00, not at the alarm time.
- On `eclair`, `evening` **is** the starry night design. On `stade`, it's the darker warm palette.
- The mood changes at the boundary even if the screen is awake; cross-fade 1–2 s.

## 4. Sleep screen

- Enters after **N minutes without touch or button input**. N stays driven by the **existing device setting** — the theme system reads it, it does not define its own timeout. Never while an alarm is ringing.
- Shows: date, large clock, next alarm (if any), wake hint. Music keeps playing.
- **Touch anywhere wakes** to the Clock screen (that touch is consumed, not passed through). A physical button press also wakes the screen *and* performs its action.
- Brightness: the BH1750 backlight logic stays as is. Additionally the theme applies a **content dim factor** (0.2–1.0) to text and decoration on the sleep screen, driven by the same lux reading (`sleep-bright` = 1.0, `sleep-dark` = 0.3 in `design/`).

## 5. Theme file

`/opt/kmp/themes/<id>/theme.json` + `fonts/` + optional `images/`. Files are in `themes/`.

```json
{
  "id": "stade",
  "name": "Stade",
  "fonts": { "display": "Bebas Neue", "body": "Inter" },
  "copy": {
    "greeting": "Bonne nuit, {name}",
    "nowPlaying": "EN LECTURE",
    "sleepHint": "TOUCHEZ POUR RÉVEILLER"
  },
  "moods": {
    "day":     { "ground": "#1D4E9E", "ink": "#FFFFFF", "accent": "#DA291C", "surface": "#173E80" },
    "evening": { "ground": "#12305F", "ink": "#EDE6D8", "accent": "#C3261B", "surface": "#1B3D73" }
  },
  "sleep": { "ground": "#050C1C", "inkMin": "#5F6C8A", "inkMax": "#D4E0FF", "decorOpacity": [0.2, 0.6] },
  "decor": { "accentStyle": "sash" },
  "images": { "clockBackground": null }
}
```

```json
{
  "id": "eclair",
  "name": "Éclair",
  "fonts": { "display": "Fredoka", "body": "Fredoka" },
  "copy": {
    "greeting": "Bonne nuit, {name} !",
    "nowPlaying": "En écoute",
    "sleepHint": "Touche l'écran pour réveiller"
  },
  "moods": {
    "day":     { "ground": "#FFD21F", "ink": "#1B1B1F", "accent": "#C8161D", "surface": "#FFFFFF",
                 "decor": { "bolt": "#E3262B", "hillBack": "#7CC85A", "hillFront": "#4FA845" } },
    "evening": { "ground": "#14163A", "ink": "#FFD21F", "accent": "#C8161D", "surface": "#FFF3B0",
                 "decor": { "hillBack": "#1F3A3A", "hillFront": "#16302C", "stars": true, "moon": true } }
  },
  "sleep": { "ground": "#0C0D22", "inkMin": "#6E5A0A", "inkMax": "#FFD21F", "hint": "#9AA0C8", "decorOpacity": [0.1, 0.7] },
  "decor": { "outline": "#1B1B1F" },
  "images": { "clockBackground": null }
}
```

- `{name}` comes from device config (set at provisioning).
- `images.*` are optional picture slots; when set, they render behind the decoration layer on that screen.
- Validate on load (schema); fall back to a built-in neutral theme if invalid, and log it.

## 6. Screens (shared layout, theme-driven)

Safe area: keep content ≥ 28 px from the panel edges (2 mm printed lip).

**Clock** — date top-left (26–30 px, bold), alarm pill top-right, large centred clock (display font, ~200–232 px), greeting under it, compact now-playing strip at the bottom when something is loaded.
- `stade`: sash rises from the bottom-right corner, clear of the digits; faint pitch markings.
- `eclair`: bolts scattered, rolling hills along the bottom; evening = stars + crescent moon + bolt constellation.

**Now Playing** — label + small clock in the header, 232 px cover on the left, title / artist, progress bar, 60–64 px touch buttons (prev / play-pause / next), volume meter that mirrors the rotary encoder.
- `stade`: progress marker is a small ball; sash moves to the **top-right** corner.
- `eclair`: progress is a 12-cell "energy" meter; outlined white card buttons with a hard shadow.
- `eclair` evening Now Playing has no dedicated mockup: render the day layout with the evening tokens (night ground, yellow ink; cards and buttons keep their black outline).

**Sleep** — see §4. `stade` keeps a faint sash; `eclair` keeps one dark hill (no stars or moon: the screen also sleeps during the day).

## 7. Selecting a theme

- Provisioning web UI (AP setup mode) gains a **theme picker** next to hostname and child's name, written to the device config file alongside hostname.
- Parent portal: change theme, child's name, schedule times. Changes apply live via WebSocket (no reboot).

## 8. Laptop emulator

The built app must also run on Mathieu's laptop as a **KMP emulator**, with no Pi hardware:

- One command (e.g. `npm run emulator`) starts the real backend in **mock-hardware mode** plus the real frontend, and opens an **800×480 device window** (exact panel size, no browser chrome inside the frame).
- Mock hardware, driven from a small control panel beside the device window and from the keyboard:
  - Buttons: `←` previous, `Space` play/pause, `→` next. Encoder: `↑`/`↓` volume, `M` mute (push).
  - Light sensor: lux slider (0–500) feeding the same dimming path as the BH1750.
  - Clock: time override + speed-up (e.g. jump to 18:59:50 to watch the 19:00 cross-fade), RTC-only mode.
  - Idle: "sleep now" button and a short idle timeout override for testing.
  - Device config: theme (`stade`/`eclair`), child's name — switches live over the WebSocket like the parent portal would.
  - Audio: plays a local sample folder through the laptop speakers.
- Mock implementations sit behind the same interfaces as the real GPIO/I2C/ALSA drivers (selected by an env flag); no `if (emulator)` branches inside UI code.
- Runs on macOS (Mathieu's laptop) with Node only; no Pi-specific packages required in mock mode.

## 9. Acceptance checklist

- [ ] Same image boots as `stade` or `eclair` purely from config
- [ ] Mood flips at 19:00 and back at 07:00, with cross-fade; survives reboot and RTC-only time (no network)
- [ ] Sleep after N min idle (existing setting); touch wakes without triggering a control; button wakes *and* acts
- [ ] Sleep content dims with ambient light; no bright areas in a dark room
- [ ] Every screen × mood × theme matches its `design/` reference at 800×480 (screenshot comparison), nothing inside the 28 px margin
- [ ] Fonts load offline
- [ ] Invalid theme file → neutral fallback, logged
- [ ] `npm run emulator` runs the full app on macOS: both themes, both moods, sleep, dimming, buttons and knob via keyboard

## 10. Decisions

- Stade accent: diagonal sash only (no side-band variant).
