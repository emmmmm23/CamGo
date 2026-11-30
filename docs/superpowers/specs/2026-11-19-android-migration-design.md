# Capturo for Android — migration plan

Status: **approved 2026-11-19** with the recommended picks: Chiikawa frames dropped from the app (7 frames ship), filters chosen in the editor only, front-camera saves mirrored as previewed, minSdk 29. Nothing has been scaffolded yet. The web app (`frontend/`, `backend/`) stays untouched as the functional reference.

## 1. Agreed scope

Stack (your choice): **native Android — Kotlin, Jetpack Compose, CameraX.** No WebView, no Flutter.

Carried over from the web app, feature for feature:

- Single photo; timed 3- and 4-photo strips (default 4, as on the web). 3-second visible countdown before each strip shot, "photo n of N" progress, cancel at any time, retake.
- 11 filters, editable after capture, always rendered from the untouched originals.
- 10 strip frames (strips only; single photos get filters only, as on the web). Real captured photos in the thumbnails.
- One renderer for preview, thumbnails and export, so they match. Finishes (tint, grain, scratches, vignette, light leak) are clipped to the photo windows; frame and character artwork keep their colours. Photos are never stretched.

New for mobile: front/rear switch, flash (rear camera only, where the hardware has it), runtime permission flow, correct rotation, explicit mirroring, save to gallery, native share sheet, lifecycle/interruption safety.

Out of scope: accounts, cloud, analytics, uploads, backend, photo import, manual layout editor, captions/date stamps, iOS.

### Decisions still open (yours)

1. **Chiikawa frames.** The three character PNGs came from the official anime site and `SOURCES.md` says they belong to their rights holders. Being publicly visible does not grant redistribution rights, so a Play Store build can't ship them without a licence. Options:
   - **(a) Drop the three Chiikawa frames from the app (my pick).** 7 frames ship. The web reference keeps them.
   - (b) Keep them only in local debug builds for personal use, and exclude them from release builds.
   - (c) Replace them with original characters you supply.
2. **Filter in the live viewfinder.** The web app lets you choose a filter before capture. The proposed camera screen doesn't show filters.
   - **(a) Filters only in the editor; plain viewfinder (my pick).** This gives a cleaner camera, no approximate preview, and less code. Captures are always unfiltered originals anyway.
   - (b) Add a filter row to the camera with a live colour-matrix approximation. Grain and leaks wouldn't show until capture.
3. **Mirroring policy.** Proposal: the front-camera preview is mirrored, and saved front-camera photos are also mirrored, so you get what you saw. The web app already exports mirrored. The rear camera is never mirrored. The alternative is to save front photos unmirrored, which keeps text readable.
4. **Minimum Android version.** Proposal: Android 10 (API 29). Gallery saving through MediaStore then needs no storage permission. This covers roughly 90%+ of active devices.

### Calls I made (correct any)

- The project lives in a new `android/` folder at the repo root, as a single Gradle module.
- The Georgia italic caption font can't be bundled (Microsoft licence). Captions use the platform serif italic. The bundled Outfit font is used for the UI.
- `instant-paper.svg` is rasterised once to PNG at a fixed size. Android has no runtime SVG-to-Bitmap API, and a raster frame keeps the existing slicing maths identical.
- An in-app "Licences" screen (reached from the camera's overflow menu) shows the CSSgram MIT, Lux MIT, Outfit OFL and CC0 credits.
- Originals are capped at a 2048 px long edge, with 4:3 capture to match the web layout. Four 12 MP ARGB bitmaps would use about 190 MB; at the 2048 px cap that drops to about 50 MB.

## 2. Screen flow and wireframes

```
 launch ─► [Permission] ─granted─► [Camera] ─shutter─► (countdown ×N) ─► [Processing] ─► [Editor] ─save/share─► [Saved sheet]
              │ denied                 ▲  │ cancel                                          │  back (unsaved) ─► [Discard?]
              ▼                        │  ▼                                                 │
         [Denied: open settings]       └──[Interrupted: continue / start over]◄─app leaves──┘
```

**Camera**
```
┌──────────────────────────────┐  status bar inset
│ [Capturo logo]   [⚡ Off] [⋮] │  flash hidden on front camera; ⋮ = Licences
│                              │
│        live preview 4:3      │
│        (large, no crop       │
│         of the 4:3 frame)    │
│             3                │  countdown, large, centred, announced by TalkBack
│      Photo 2 of 4  ● ● ○ ○   │  progress (strip session only)
├──────────────────────────────┤
│  Single   3-shot  [4-shot]   │  segmented, 48dp
│  [↺ Switch]  ( ◯ )  [✕ Cancel]│  shutter 80dp; Cancel replaces nothing, appears only mid-session
└──────────────────────────────┘  gesture-nav inset
```

**Editor (strip)**
```
┌──────────────────────────────┐
│ [← Retake]          [Share]  │
│                              │
│     finished strip preview   │  fit, never stretched; spinner overlay while re-rendering
│                              │
├──────────────────────────────┤
│  [ Frames ]   Filters        │  tabs
│  ▣ ▢ ▢ ▢ ▢ ▢ ▢  →            │  horizontal thumbnails of the real strip; selected = 3dp forest ring + check + "Selected" for TalkBack
│  [      Save to gallery     ]│  primary, terracotta
└──────────────────────────────┘
```
For a single photo, the editor shows the Filters tab only.

**Saved sheet (bottom sheet)**: "Saved to Pictures/Capturo" ✓ · [Share] · [Take another] · [Keep editing]. Choosing "Take another" goes straight back to the Camera.

**State designs**
| State | Shows | Actions |
|---|---|---|
| Permission not yet asked | logo, one line on why the camera is needed, "photos stay on your phone" | Allow camera |
| Permission denied (permanently) | same layout, explanation | Open settings (re-checked on resume) |
| Camera unavailable / in use / no camera | message by cause | Try again |
| Capture interrupted (app left mid-strip) | "Paused after photo 2 of 4", thumbnails of the shots taken | Continue (resumes countdown for shot 3) · Start over |
| Processing | strip silhouette with progress indicator, "Developing your strip…" | none (short) |
| Save failed | inline error banner in the editor; originals and edits untouched | Try again · Share instead |
| Discard edits (back or retake with an unsaved result) | dialog "Discard this strip?" | Discard · Keep editing |
| Frame artwork missing | that frame's thumbnail is disabled with a label; the others still work | none |

Motion: 200 ms crossfade when the preview changes, plus a countdown number scale-in. Both drop to instant when the system animator scale is 0 (Remove animations).

Accessibility: 48dp minimum targets, content descriptions on every icon button, countdown via a polite live region, layouts that reflow at 200% font scale (the editor panel scrolls), and edge-to-edge with system bar and gesture insets.

## 3. Reuse vs rewrite

| Web piece | Mobile |
|---|---|
| `photoFilters.js` filter list, names, notes, CSS values, finish params | **Reused as data**: transcribed verbatim into Kotlin |
| CSS `filter` strings run by Canvas `ctx.filter` | **Rewritten**: a pixel pass applying each CSS function in order with clamping, per the Filter Effects spec |
| Tint blend (`screen`, `soft-light`) | **Rewritten**, inside the same pixel pass (no API-level dependency) |
| Grain LCG + `makeGrainPixels`, seeds, scratches, vignette, light leak | **Ported line for line** to Android `Canvas` (same seeds, so the same texture) |
| `stripDesigns.js` data + `frameLayout` slicing + motifs | **Ported** to Android `Canvas`/`Path`; geometry is identical |
| Frame PNGs, Capturo logo, Outfit, licence files | **Reused** (SVG frame rasterised; logo SVG converted to a VectorDrawable) |
| `useCamera.js` getUserMedia/video | **Rewritten** with CameraX |
| Capture into one composed canvas | **Changed**: one original Bitmap per shot, plus a JPEG copy on disk for recovery |
| Countdown/cancel/stale-id logic | **Same rules**, rewritten as a coroutine-driven session in a ViewModel |
| Vue components, Anime.js | **Rewritten** in Compose; Anime.js not needed |
| Vitest tests | **Rewritten** as JUnit (logic) and instrumented (render/camera) tests |

## 4. Architecture

One app module, five packages, with no DI framework and no navigation library (the screen is a sealed state held in one ViewModel):

- `render/`: `Filters.kt` (filter data + pure `IntArray` colour pass), `Finish.kt` (grain/vignette/leak/scratches), `StripRenderer.kt` (`render(originals, design, filter, width): Bitmap`), `Designs.kt`. Pure function of its inputs, so stale results are simply discarded.
- `camera/`: `CameraController` wrapper over CameraX `ProcessCameraProvider` bound to the Activity lifecycle (this releases the camera on stop automatically); lens switch, flash, `takePicture` → upright, optionally mirrored, downscaled Bitmap.
- `session/`: `CaptureViewModel` state machine (Idle → Countdown(n, shot) → Capturing → Processing → Editing / Interrupted / Error). Countdown and render run in `viewModelScope` jobs; cancel or navigation cancels the job; every render carries a revision number and older results are dropped.
- `store/`: `SessionStore` (originals as JPEG + a tiny JSON of mode/frame/filter in `filesDir/session/`, cleared on retake/discard, read on cold start for recovery), `Exporter` (MediaStore `Pictures/Capturo` with `IS_PENDING`; share via a `FileProvider` cache file + `ACTION_SEND` chooser).
- `ui/`: Compose screens + theme tokens (cream `#F8F7F3`, charcoal `#292C29`, forest `#334D40`, terracotta `#A23F2E`, Outfit).

Rendering runs on `Dispatchers.Default`. The preview renders at screen width, the export at full original width, and thumbnails from 320 px copies made once at capture.

Dependencies (all first-party, latest stable versions checked against developer.android.com when scaffolding): Compose BOM (ui, material3, foundation), `activity-compose`, `lifecycle-viewmodel-compose` / `lifecycle-runtime-compose`, `core-ktx`, CameraX (`camera-core`, `camera-camera2`, `camera-lifecycle`, `camera-view`). Tests: JUnit, AndroidX Test/Espresso, Compose UI test. No Robolectric, Hilt, Coil, Accompanist or navigation library.

### Approaches considered for the filter port
| Approach | Trade-off |
|---|---|
| **Per-pixel `IntArray` pass, functions applied in order with clamping (chosen)** | Matches the browser closely; pure Kotlin, so it can be unit tested on the JVM; about 50–150 ms for a 2048 px photo off the main thread |
| Compose functions into one `ColorMatrix`, apply via `Paint` | Fast and GPU-friendly, but no clamping between steps, so it visibly diverges on `brightness(1.1) contrast(.85)` combinations; soft-light needs API 29 `BlendMode` |
| RenderScript / AGSL shader | RenderScript is deprecated; AGSL needs API 33 and adds GPU complexity the photo sizes don't need |

## 5. Milestones (each independently testable)

| # | Milestone | Done when |
|---|---|---|
| M0 | Toolchain + empty app | You've installed Android Studio; `android/` builds with the Gradle wrapper, launches a themed blank screen on an emulator. Repo put under git (with your OK) before code lands. |
| M1 | Filter maths | JVM tests: each of the 11 filters matches **golden pixels generated from the real web app** (a test pattern rendered through browser Canvas and recorded as a fixture) within ±2/255; filtering twice from originals gives identical output (no stacking); LCG grain bytes match `makeGrainPixels`. |
| M2 | Strip renderer + assets | Instrumented tests: every frame × {3,4} shots renders with the expected size; the photo-window aspect equals the source aspect (no stretching); frame pixels outside windows are identical between Original and Grunge (finishes stay clipped); preview (scaled) and export downscaled match within tolerance; missing artwork yields a typed error, not a crash. |
| M3 | Camera | Permission flow incl. denied → settings → return; preview; lens switch; flash on rear; single capture produces an upright 4:3 original, mirrored only on front. Instrumented + emulator check. |
| M4 | Strip session | JVM tests with a test dispatcher: exactly N shots, countdown 3-2-1 per shot, cancel mid-countdown takes no further shot, double-tapping the shutter starts one session, ON_STOP → Interrupted keeps the shots, Continue takes the remaining ones, and recovery after process death restores the originals. |
| M5 | Editor | Frame/filter switching re-renders from originals; rapid switching shows only the last choice (stale render test); thumbnails show real photos; discard dialog; processing state. |
| M6 | Save & share | Save lands in Pictures/Capturo and is confirmed; a simulated MediaStore failure shows the error and keeps the work; repeated Save taps save once; share sheet opens with the JPEG. |
| M7 | Accessibility + device pass | TalkBack walkthrough, 200% font, Remove-animations, gesture nav vs 3-button; README "Android" section; final report. |

## 6. Device testing and risks

Testing labels in every report: **automated (JVM)**, **automated (instrumented, emulator)**, **manual emulator**, **manual physical device**.
- Emulators: API 29 and the latest stable API, phone size; the emulator's virtual scene camera covers front and rear.
- Physical device: needed for real rotation/sensor orientation, flash, front-camera mirroring and memory under 12 MP+ sensors. **Do you have an Android phone with USB debugging available?** Without one, these items stay "unverified" in the report.

Risks:
1. **Filter parity**: the browser's CSS filters may differ slightly (colour space, rounding). Mitigated by golden fixtures taken from the actual web build, with a tolerance.
2. **OEM camera quirks**: sensor orientation and some front cameras that pre-mirror. Mitigated by using CameraX `rotationDegrees` rather than EXIF guesses, plus a physical check.
3. **Memory**: capped originals, a single full-size render at a time, and bitmaps recycled when a session is discarded.
4. **Licensing**: the Chiikawa decision above. The Unsplash sample photos aren't needed in the app.
5. **Toolchain**: no SDK installed yet, and the default JDK is 8. The Android Studio install is a prerequisite I can't do for you.
6. **No version control** in the repo today, so a bad change has no rollback. I recommend `git init` plus an initial commit of the current web app first.
