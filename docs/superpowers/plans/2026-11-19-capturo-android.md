# Capturo Android Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A native Android Capturo app that captures single photos and timed 3/4-shot strips, lets users restyle them with the web app's 11 filters and 7 licensable frames, and saves or shares results that match the preview.

**Architecture:** One Gradle app module in `android/`. Five packages: `render` (a pure function from originals, design and filter to a Bitmap), `camera` (a CameraX wrapper), `session` (a coroutine state machine plus the ViewModel), `store` (originals on disk, MediaStore, share) and `ui` (Compose). Pure-Kotlin logic is tested on the JVM. Bitmap, Canvas and camera code is tested as instrumented tests on an emulator.

**Tech Stack:** Kotlin, Jetpack Compose (Material 3), CameraX (`core`, `camera2`, `lifecycle`, `view`), AndroidX Lifecycle/Activity. Tests: JUnit 4, kotlinx-coroutines-test, AndroidX Test, Compose UI test. All versions are the latest stable at scaffold time (Android Studio's template plus developer.android.com release pages).

**Spec:** `docs/superpowers/specs/2026-11-19-android-migration-design.md` (approved 2026-11-19)

## Global Constraints

- Package `com.capturo.app`; app name "Capturo"; `minSdk 29`; target and compile SDK = latest stable.
- The web app in `frontend/` and `backend/` stays unmodified, apart from read-only use as the golden-fixture source.
- No network permission, no uploads, no analytics, accounts or backend. The manifest declares only `CAMERA`.
- Frames shipped: Pinned instant, Vintage postage, Golden cinema, Classic cream, Sweetheart, Midnight, Meadow. **Chiikawa, Hachiware and Usagi are not shipped.**
- Filters (id → name), in this order: original Original, vintage Warm vintage, mono Black & white, sepia Sepia, faded Faded film, retro77 Retro 1977, matte Matte vintage, silver Silver screen, oldphoto Old photo, grunge Grunge vintage, disposable Disposable. Values are copied verbatim from `frontend/src/photoFilters.js`.
- Colours: cream `#F8F7F3`, charcoal `#292C29`, forest `#334D40`, terracotta `#A23F2E`. UI font: Outfit (`frontend/public/assets/outfit.woff2`). Caption font: `Typeface.create(Typeface.SERIF, Typeface.ITALIC)`.
- Mirroring: the front camera is mirrored in both the preview and the saved originals; the rear camera is never mirrored.
- Originals: 4:3, capped at a 2048 px long edge, upright. They are never modified after capture.
- Strip countdown: 3 → 2 → 1 at 1000 ms per tick before every strip shot. Single photos have no countdown. The default mode is 4-shot.
- Touch targets ≥ 48dp. Every icon-only control has a contentDescription. Motion is ≤ 200 ms and instant when `Settings.Global.ANIMATOR_DURATION_SCALE == 0`.
- Gallery location: `Pictures/Capturo`, JPEG quality 94. File name: `Capturo_yyyyMMdd_HHmmss.jpg`.

## Review Focus

1. Rapid frame/filter taps while a render is running: only the last choice is shown and nothing crashes (Task 11 `rapidSelection_showsOnlyLast`).
2. The app goes to the background mid-countdown: no shot is taken while stopped, and the user returns to Interrupted with the shots kept (Task 6 `interrupt_duringCountdown_keepsShots`, Task 10 `backgroundMidStrip_showsInterrupted`).
3. Rotating the device or a configuration change mid-session or mid-edit: state survives, and no second session starts (Task 10 `recreate_keepsState`).
4. A MediaStore insert/write failure (storage full): an error is shown, no half-written gallery row is left, and the edit stays (Task 9 `writeFailure_deletesPendingRow`).
5. Switching lens or mode during a strip session: both are disabled until the session ends (Task 10 `sessionActive_disablesLensAndMode`).

---

### Task 1: Toolchain, project and repo baseline

**Files:**
- Create (via Android Studio "Empty Activity" template, by the user): `android/` with Gradle wrapper, `app/build.gradle.kts`, `gradle/libs.versions.toml`
- Modify: `android/app/build.gradle.kts`, `android/gradle/libs.versions.toml`, `android/app/src/main/AndroidManifest.xml`
- Create: `android/app/src/main/res/font/outfit.ttf` (converted from woff2; Android fonts can't be woff2), `android/app/src/main/res/xml/file_paths.xml`, `android/app/src/main/java/com/capturo/app/ui/Theme.kt`, `.gitignore` additions

- [ ] **Step 1:** User: install Android Studio (stable) and finish its setup wizard (SDK + licences). Create an Empty Activity (Compose) project: name Capturo, package `com.capturo.app`, location `C:\Users\Juan Miguel\CamGo\android`, minimum SDK API 29, Kotlin DSL. Create an emulator with the latest stable system image.
- [ ] **Step 2:** With the user's OK: `git init` at the repo root, check that `.gitignore` excludes `node_modules`, `vendor`, `android/.gradle`, `android/build`, `android/app/build`, `android/local.properties`, then make the initial commit of the current tree.
- [ ] **Step 3:** Add the CameraX and lifecycle-viewmodel-compose / lifecycle-runtime-compose libraries to the version catalog, plus `kotlinx-coroutines-test` (testImplementation). Remove template dependencies that aren't used.
- [ ] **Step 4:** Manifest: `<uses-permission android:name="android.permission.CAMERA"/>`, `<uses-feature android:name="android.hardware.camera.any" android:required="true"/>`, `FileProvider` authority `com.capturo.app.files` with `file_paths.xml` exposing `cache-path name="share" path="share/"`.
- [ ] **Step 5:** `Theme.kt`: a `CapturoTheme` light colour scheme from the Global Constraints colours (background/surface cream, onBackground charcoal, primary forest, secondary/tertiary terracotta) and Outfit as the typography family. Enable edge-to-edge in `MainActivity`.
- [ ] **Step 6:** Verify: `cd android; .\gradlew.bat assembleDebug testDebugUnitTest` → BUILD SUCCESSFUL. The app launches on the emulator and shows a cream screen.
- [ ] **Step 7:** Commit `chore(android): scaffold Capturo Android app`.

### Task 2: Golden fixtures from the web app

**Files:**
- Create: `android/tools/goldens.js` (an ES module run in a browser page served by the web app's Vite dev server)
- Create (generated): `android/app/src/test/resources/filter-golden.json`, `android/app/src/test/resources/grain-golden.json`, `android/app/src/androidTest/assets/golden/shot{1..4}.png`, `android/app/src/androidTest/assets/golden/<designId>-<count>.png` (7 designs × {3,4}) and `single-<filterId>.png` (11)
- Create: `android/app/src/main/assets/frames/instant-paper.png` (the SVG rasterised at its declared 328.5×406.88 size × 4), `postage.png`, `cinema.png` (copied), `android/app/src/main/res/drawable-nodpi/capturo_logo.png` (`Capturo.svg` rasterised at 3×: 636×387; the SVG embeds a raster pattern, so a VectorDrawable isn't viable)

**Interfaces:**
- Produces: `filter-golden.json` = `{ "input": [Int ARGB…64], "filters": { "<id>": [Int ARGB…64] } }`, where the input is a 64-colour pattern (each channel ∈ {0, 85, 170, 255}). Output = browser `ctx.filter = css` then `drawImage`, then the `tint` fill with its blend/opacity, read back with `getImageData`. No grain, vignette or scratches.
- Produces: `grain-golden.json` = `{ "seed1": [first 256 bytes of makeGrainPixels(1)], "seed97": [...] }`.
- Produces: golden PNGs of `createStripCanvas` at output width 480 from four synthetic 640×480 shots (distinct gradients + a centre cross per shot), with `effect` set to Grunge vintage for strips, and each filter for `single-*`.

- [ ] **Step 1:** Write `goldens.js`, importing `/src/photoFilters.js` and `/src/stripDesigns.js` and returning a JSON object of the above (PNGs as base64). It builds the `capture` object the same way `useCamera.capturePhoto` composes it (border = `round(640*.035)`, cream `#fffdf4` fill, shots stacked; no mirroring, because the synthetic shots stand in for already-oriented originals).
- [ ] **Step 2:** Run it: start `frontend` `npm run dev`, open `http://127.0.0.1:5174` in the built-in browser, `await import('/android-tools/goldens.js')` (served via a temporary copy in `frontend/public/` that is deleted afterwards), and write the outputs to the paths above.
- [ ] **Step 3:** Verify that the files exist, `filter-golden.json` has 11 keys × 64 values, and the PNG count is 4 + 14 + 11 = 29.
- [ ] **Step 4:** Commit `test(android): add golden fixtures rendered by the web app`.

### Task 3: Filter definitions and colour pass

**Files:**
- Create: `android/app/src/main/java/com/capturo/app/render/Filters.kt`
- Test: `android/app/src/test/java/com/capturo/app/render/FiltersTest.kt`

**Interfaces:**
- Produces:
  - `sealed interface CssOp { data class Sepia(val a: Float); data class Grayscale(val a: Float); data class Saturate(val a: Float); data class Contrast(val a: Float); data class Brightness(val a: Float) }`
  - `data class Tint(val argb: Int, val blend: Blend, val opacity: Float)`; `enum class Blend { SCREEN, SOFT_LIGHT }`
  - `data class Finish(val tint: Tint? = null, val grain: Float = 0f, val vignette: Float = 0f, val distressed: Boolean = false, val lightLeak: Boolean = false)`
  - `data class PhotoFilter(val id: String, val name: String, val note: String, val ops: List<CssOp>, val finish: Finish)`
  - `val photoFilters: List<PhotoFilter>` (11, order and values from `photoFilters.js`)
  - `fun applyColor(pixels: IntArray, filter: PhotoFilter): IntArray`: returns a new array and never mutates its input

- [ ] **Step 1: Write failing tests**
  - `everyFilter_matchesWebGolden`: for each id, every channel of `applyColor(input)` is within ±2 of the golden value.
  - `applyColor_doesNotMutateInput`: the input array equals its copy after the call.
  - `reapplyingFromOriginal_isIdempotent`: `applyColor(orig, grunge)` called twice gives equal arrays; switching sepia→grunge from the original equals grunge from the original (no stacking).
  - `filterList_matchesWebOrder`: the ids equal the Global Constraints order.
- [ ] **Step 2:** Run `.\gradlew.bat testDebugUnitTest --tests *FiltersTest` → FAIL (unresolved references).
- [ ] **Step 3: Implement.** Channels are 0..1 floats. Ops apply in list order, and **each op's output is clamped to [0,1]**. Use the Filter Effects Level 1 matrices, with `s = 1 − min(1, a)` for sepia/grayscale and `s = a` for saturate:
  ```
  sepia      [.393+.607s .769-.769s .189-.189s | .349-.349s .686+.314s .168-.168s | .272-.272s .534-.534s .131+.869s]
  grayscale  [.2126+.7874s .7152-.7152s .0722-.0722s | .2126-.2126s .7152+.2848s .0722-.0722s | .2126-.2126s .7152-.7152s .0722+.9278s]
  saturate   [.213+.787s .715-.715s .072-.072s | .213-.213s .715+.285s .072-.072s | .213-.213s .715-.715s .072+.928s]
  contrast   v*a + (.5 - .5a)        brightness   v*a
  ```
  Then the tint: `screen = 1-(1-b)(1-t)`, and W3C soft-light: `t<=.5 ? b-(1-2t)b(1-b) : b+(2t-1)(D(b)-b)`, with `D(b) = b<=.25 ? ((16b-12)b+4)b : sqrt(b)`. Result = `b + (blend-b)*opacity`. Round to 0..255. If the golden test fails beyond ±2, compare against the golden values to find the step that differs (for example, the browser working in linear light) and adjust that step. Don't widen the tolerance.
- [ ] **Step 4:** Run the tests → PASS.
- [ ] **Step 5:** Commit `feat(render): port CSS filter colour pipeline`.

### Task 4: Grain and strip geometry (pure Kotlin)

**Files:**
- Create: `android/app/src/main/java/com/capturo/app/render/Grain.kt`, `render/Designs.kt`, `render/StripLayout.kt`
- Test: `android/app/src/test/java/com/capturo/app/render/GrainTest.kt`, `StripLayoutTest.kt`

**Interfaces:**
- Produces:
  - `fun grainPixels(seed: Int, size: Int = 96): IntArray` (ARGB; same LCG as `makeGrainPixels`)
  - `class Lcg(seed: Int) { fun next(): Double }`: `state = state*1664525 + 1013904223` (uint32), returns `state / 2^32`
  - `data class StripDesign(val id: String, val name: String, val description: String, val paper: Int, val ink: Int, val accent: Int?, val caption: String, val frameAsset: String?, val window: FloatArray?, val cropTop: Float = 0f, val rowEnd: Float? = null, val footerStart: Float? = null)`. `val stripDesigns: List<StripDesign>` holds the 7 shipped designs with values from `stripDesigns.js`; `frameAsset` = `"frames/instant-paper.png"` etc.
  - `data class Box(val x: Float, val y: Float, val w: Float, val h: Float)`
  - `data class StripLayout(val width: Int, val height: Int, val photos: List<Box>)`
  - `fun stripLayout(design: StripDesign, count: Int, shotW: Int, shotH: Int, frameW: Int = 0, frameH: Int = 0): StripLayout`, in the native (unscaled) coordinates `createStripCanvas` uses: source width = `shotW + 2*border`, border = `round(shotW*.035)` when count > 1. The frame branch follows `frameLayout`; the plain branch adds a footer of `round(sourceW*.2)`. Count 1 → the shot itself.

- [ ] **Step 1: Write failing tests**
  - `grain_matchesWeb`: the alpha/shade bytes of `grainPixels(1)` and `grainPixels(97)` equal `grain-golden.json`.
  - `layout_neverStretches`: for every design × {3,4} × shot sizes {640×480, 2048×1536, 1536×2048}, every `photos[i].w / photos[i].h` equals `shotW/shotH` within 0.5%.
  - `layout_matchesWebSize`: for 640×480 shots, `width`/`height` scaled to output width 480 equal the matching golden PNG dimensions (±1 px). Frame sizes come from the assets: postage 600×600, cinema 591×1772, instant-paper at 4× its SVG size.
  - `layout_photosInsideCanvasAndDisjoint`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement as specified. Port `frameLayout` term for term.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(render): port grain generator and strip geometry`.

### Task 5: Strip renderer

**Files:**
- Create: `android/app/src/main/java/com/capturo/app/render/StripRenderer.kt`, `render/FinishPainter.kt`, `render/Artwork.kt`
- Test: `android/app/src/androidTest/java/com/capturo/app/render/StripRendererTest.kt`

**Interfaces:**
- Consumes: `applyColor`, `photoFilters`, `stripLayout`, `stripDesigns`, `grainPixels`, `Lcg`.
- Produces:
  - `class MissingArtworkException(designId: String) : Exception()`
  - `object Artwork { fun load(context: Context): Map<String, Bitmap> }`: decodes `frameAsset`s. A missing or undecodable file is left out of the map, not thrown.
  - `fun renderStrip(shots: List<Bitmap>, design: StripDesign, filter: PhotoFilter, outputWidth: Int, artwork: Map<String, Bitmap>): Bitmap`. It throws `MissingArtworkException` when the design needs a frame that is absent, never reads or modifies `shots`' pixels in place, and returns a new ARGB_8888 bitmap.
  - `fun paintFinish(canvas: Canvas, box: Box, finish: Finish, seed: Int)`: ported `drawPhotoFinish` minus the tint (already applied in `applyColor`). Clipped to `box`. Uses the same seed per shot (`shot + 1`; single = 1) and `Lcg(seed*97)` for the scratches.

- [ ] **Step 1: Write failing tests** (load golden shots from androidTest assets)
  - `strip_matchesWebGolden`: for each design × {3,4}, the mean absolute channel difference against `golden/<id>-<count>.png` is ≤ 6. The bottom caption band is excluded, because the fonts differ.
  - `single_matchesWebGolden`: each filter at single size has a mean diff ≤ 4.
  - `finishStaysInsidePhotos`: Original vs Grunge renders of the same design have pixels outside the `photos` boxes that are identical.
  - `originalsUntouched`: shot pixels hash the same before and after rendering.
  - `missingFrame_throwsTyped`: an empty artwork map with `retro-cinema` throws `MissingArtworkException`.
  - `previewScaleMatchesExport`: a render at 480 vs a render at 1920 downscaled to 480 has a mean diff ≤ 3.
- [ ] **Step 2:** Run `.\gradlew.bat connectedDebugAndroidTest` (emulator running) → FAIL.
- [ ] **Step 3:** Implement. Per photo: extract its pixels (scaled to the destination box with `Bitmap.createScaledBitmap(filter=true)` first, so the colour pass runs at output size), `applyColor`, draw, then `paintFinish`. Paper, frame slices and motifs (heart/star/leaf paths from `drawMotif`) follow `createStripCanvas`/`drawFrameStrip` order exactly. The caption uses the serif italic at the web's size factors.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(render): strip renderer with frame and finish parity`.

### Task 6: Capture session state machine

**Files:**
- Create: `android/app/src/main/java/com/capturo/app/session/CaptureSession.kt`
- Test: `android/app/src/test/java/com/capturo/app/session/CaptureSessionTest.kt`

**Interfaces:**
- Produces:
  - `sealed interface SessionState<out T> { object Idle; data class Countdown(val shot: Int, val of: Int, val seconds: Int, val taken: List<T>); data class Shooting(val shot: Int, val of: Int, val taken: List<T>); data class Interrupted(val taken: List<T>, val of: Int); data class Done(val shots: List<T>); data class Failed(val reason: FailReason, val taken: List<T>) }` with `enum class FailReason { CAMERA }`. `shot` is 1-based.
  - `class CaptureSession<T>(private val scope: CoroutineScope, private val shoot: suspend () -> T)` with `val state: StateFlow<SessionState<T>>`, `fun start(count: Int)` (ignored unless Idle; count ∉ {3,4} → 1), `fun cancel()` (→ Idle, drops shots), `fun interrupt()` (Countdown/Shooting → Interrupted, keeping the shots), `fun resume()` (Interrupted → continues at shot `taken.size + 1`), `fun reset()`, `fun restore(taken: List<T>, of: Int)` (→ Interrupted, or Done when complete).

- [ ] **Step 1: Write failing tests** (`runTest`, `StandardTestDispatcher`, the fake `shoot` returns an incrementing Int)
  - `single_takesOneShot_noCountdown`
  - `strip4_takesExactlyFour_withCountdown321Each`: records the states and asserts the seconds sequence `[3,2,1]` before each Shooting, 4 shots, total virtual time 12000 ms.
  - `cancel_duringCountdown_takesNoFurtherShot`
  - `doubleStart_startsOneSession`
  - `interrupt_duringCountdown_keepsShots`, then `resume_takesRemaining`: interrupt after shot 2 → Interrupted(taken=[1,2]); resume → Done([1,2,3,4]).
  - `shootThrows_goesToFailed_keepsTaken`
  - `cancel_whileShootSuspended_ignoresLateResult`: the shoot completes after cancel, and the state stays Idle.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement with one `Job` for the active run. Cancel/interrupt cancel it, and the run checks `isActive` before committing each shot.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(session): strip capture state machine`.

### Task 7: Session persistence

**Files:**
- Create: `android/app/src/main/java/com/capturo/app/store/SessionStore.kt`
- Test: `android/app/src/androidTest/java/com/capturo/app/store/SessionStoreTest.kt`

**Interfaces:**
- Produces: `class SessionStore(dir: File)` (the app uses `File(filesDir, "session")`) with `fun saveShot(index: Int, bitmap: Bitmap)` (JPEG 95, written atomically to a temp file, then renamed), `fun saveMeta(meta: SessionMeta)`, `fun load(): SavedSession?`, `fun clear()`. `data class SessionMeta(val count: Int, val designId: String, val filterId: String, val saved: Boolean)`. `data class SavedSession(val meta: SessionMeta, val shots: List<Bitmap>)`. Meta is stored as `meta.properties` (java.util.Properties, so no JSON dependency).

- [ ] **Step 1: Write failing tests:** `roundTrip_restoresShotsAndMeta`, `partialWrite_ignored` (a stray `.tmp` file isn't loaded), `corruptMeta_returnsNull_keepsFiles`, `clear_removesAll`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(store): persist session originals for recovery`.

### Task 8: Camera controller and orientation

**Files:**
- Create: `android/app/src/main/java/com/capturo/app/camera/CameraController.kt`, `camera/Orient.kt`
- Test: `android/app/src/androidTest/java/com/capturo/app/camera/OrientTest.kt`

**Interfaces:**
- Produces:
  - `fun orient(src: Bitmap, rotationDegrees: Int, mirror: Boolean, maxEdge: Int = 2048): Bitmap`: rotates, then mirrors horizontally in the upright frame, centre-crops to 4:3 in the upright orientation (4:3 landscape or 3:4 portrait, whichever is nearer), and scales so the long edge is ≤ maxEdge.
  - `class CameraController(context: Context)`: `suspend fun bind(owner: LifecycleOwner, preview: PreviewView, lens: Lens)`, `val hasFlash: StateFlow<Boolean>`, `fun setFlash(mode: FlashMode)`, `suspend fun capture(): Bitmap` (oriented original), `fun availableLenses(): Set<Lens>`. `enum class Lens { FRONT, BACK }`; `enum class FlashMode { OFF, ON, AUTO }`. Bind errors are thrown as `CameraUnavailableException(cause: CameraErrorKind)` with `enum class CameraErrorKind { NO_CAMERA, IN_USE, OTHER }`.
  - Use case setup: `Preview` + `ImageCapture` (`CAPTURE_MODE_MINIMIZE_LATENCY`, `ResolutionSelector` with `AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY` and a `ResolutionStrategy` bound near 2048×1536), bound with `bindToLifecycle` so CameraX releases the camera on stop. `capture()` uses `takePicture(executor, OnImageCapturedCallback)`, `ImageProxy.toBitmap()`, `orient(…, imageInfo.rotationDegrees, mirror = lens == FRONT)`, and always closes the proxy.

- [ ] **Step 1: Write failing tests:** `orient_rotate90_swapsDimensions`, `orient_mirror_flipsMarker` (a red marker in the top-left of the upright image ends up top-right when mirrored), `orient_capsLongEdge`, `orient_cropsTo4x3_noStretch` (a 16:9 source gives a 4:3 output with circles still round, measured by marker spacing).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. Check the CameraX APIs used against the current developer.android.com reference first. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(camera): CameraX controller and orientation`.

### Task 9: Save and share

**Files:**
- Create: `android/app/src/main/java/com/capturo/app/store/Exporter.kt`
- Test: `android/app/src/androidTest/java/com/capturo/app/store/ExporterTest.kt`

**Interfaces:**
- Produces: `class Exporter(private val resolver: ContentResolver, private val cacheDir: File)` with `suspend fun saveToGallery(bitmap: Bitmap, now: Instant = Instant.now()): Result<Uri>` (MediaStore.Images `RELATIVE_PATH=Pictures/Capturo`, `IS_PENDING=1` → write → `IS_PENDING=0`; on any failure, delete the row and return the failure) and `suspend fun shareIntent(context: Context, bitmap: Bitmap): Intent` (writes `cache/share/capturo-share.jpg`, `FileProvider` URI, `ACTION_SEND` `image/jpeg`, `FLAG_GRANT_READ_URI_PERMISSION`, wrapped in `Intent.createChooser`).

- [ ] **Step 1: Write failing tests:** `save_landsInPicturesCapturo` (query by the returned URI: the relative path and a non-pending row), `writeFailure_deletesPendingRow` (a `ContentResolver` wrapper whose `openOutputStream` throws → the result is a failure and no row with that display name remains), `share_intentHasReadGrantAndJpeg`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. To make failures injectable, `Exporter` takes an `open: (Uri) -> OutputStream?` parameter that defaults to `resolver::openOutputStream`. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(store): gallery save and share sheet`.

### Task 10: App state, camera screen, permission and error states

**Files:**
- Create: `android/app/src/main/java/com/capturo/app/session/CapturoViewModel.kt`, `ui/CameraScreen.kt`, `ui/PermissionScreen.kt`, `ui/StatusScreens.kt` (unavailable, interrupted, processing)
- Modify: `MainActivity.kt`
- Test: `android/app/src/androidTest/java/com/capturo/app/ui/CameraFlowTest.kt`

**Interfaces:**
- Consumes: `CaptureSession<Bitmap>`, `CameraController`, `SessionStore`, `renderStrip`, `Artwork`.
- Produces: `sealed interface Screen { Permission(val permanentlyDenied: Boolean); Camera; CameraUnavailable(val kind: CameraErrorKind); Interrupted(val taken: Int, val of: Int); Processing; Editor; }` exposed as `CapturoViewModel.screen: StateFlow<Screen>`. Also `mode: StateFlow<Int>` (1/3/4, default 4), `lens: StateFlow<Lens>`, `session: StateFlow<SessionState<Bitmap>>`, and the actions `onPermission(granted: Boolean, shouldShowRationale: Boolean)`, `shutter()`, `cancel()`, `switchLens()`, `setMode(Int)`, `setFlash(FlashMode)`, `onStop()` (→ `session.interrupt()`), `resume()`, `startOver()`. Each shot is saved via `SessionStore` as soon as it is taken. On cold start, `init` calls `store.load()` and restores (Interrupted, or Editor when the session was complete). Process death mid-strip is therefore recoverable.

- [ ] **Step 1: Write failing tests** (a Compose UI test on `MainActivity`; camera permission granted with `GrantPermissionRule`; the emulator's virtual camera)
  - `shutter4_showsCountdownAndProgress`: after tapping the shutter, the "3" text and "Photo 1 of 4" are visible.
  - `cancelMidStrip_returnsToCamera`
  - `sessionActive_disablesLensAndMode`
  - `backgroundMidStrip_showsInterrupted` (`ActivityScenario.moveToState(CREATED)` then `RESUMED`): the "Paused after photo" text, Continue and Start over are visible.
  - `recreate_keepsState`: `scenario.recreate()` mid-countdown keeps the session (no reset, no second session).
  - `denied_showsOpenSettings`: driven by `onPermission(false, false)` on the ViewModel.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement the screens from the spec's wireframes. The countdown text uses `Modifier.semantics { liveRegion = LiveRegionMode.Polite }`. The shutter is an 80dp circle with the contentDescription "Take photo" or "Start 4-photo strip". Flash shows only when `hasFlash` and the lens is BACK. `ON_STOP` is observed via `LifecycleEventObserver` in `MainActivity`. Lifecycle-safe binding: re-bind on lens change and on return from Interrupted. Permission: `rememberLauncherForActivityResult(RequestPermission)`; "Open settings" launches `ACTION_APPLICATION_DETAILS_SETTINGS`, and the permission is re-checked on `ON_RESUME`.
- [ ] **Step 4:** Run → PASS. Manual emulator check: front/back switch, single and 4-shot capture, and denying permission, then granting it via settings.
- [ ] **Step 5:** Commit `feat(ui): camera screen, session flow and states`.

### Task 11: Editor, saved sheet, discard and save failure

**Files:**
- Create: `android/app/src/main/java/com/capturo/app/session/EditorState.kt`, `ui/EditorScreen.kt`, `ui/SavedSheet.kt`
- Modify: `CapturoViewModel.kt`
- Test: `android/app/src/androidTest/java/com/capturo/app/ui/EditorFlowTest.kt`

**Interfaces:**
- Consumes: Task 10's ViewModel, `renderStrip`, `Exporter`, `SessionStore.saveMeta`.
- Produces: `data class EditorState(val count: Int, val designId: String, val filterId: String, val preview: Bitmap?, val rendering: Boolean, val designThumbs: Map<String, Bitmap?>, val filterThumbs: Map<String, Bitmap?>, val unavailableDesigns: Set<String>, val saved: Boolean, val saveError: Boolean, val busySaving: Boolean)`. ViewModel actions: `selectDesign(id)`, `selectFilter(id)`, `save()`, `share(context)`, `retake(confirmed: Boolean)`, `dismissSaved()`, `takeAnother()`. `val events: SharedFlow<UiEvent>` with `ShowDiscardDialog`, `Saved`, `LaunchShare(Intent)`.
- Rules: each selection cancels the previous render job and increments a revision, and results with an old revision are dropped. Renders always start from the stored originals. Thumbnails are rendered once per filter or design change at 160 px wide from 320 px-wide copies of the originals. `save()` is ignored while `busySaving` is set. Export renders at the originals' full native width. `retake(false)` with `!saved` emits `ShowDiscardDialog`. Default design `classic`, default filter `original`.

- [ ] **Step 1: Write failing tests**
  - `rapidSelection_showsOnlyLast`: tap 5 frames within 100 ms; once idle, the selected design is the last one and `preview` matches `renderStrip` for that design (by pixel hash).
  - `filterSwitch_rendersFromOriginals`: sepia → grunge → original gives a preview equal to a fresh Original render.
  - `doubleSave_savesOnce`: a fake `Exporter` counts calls.
  - `saveFailure_showsErrorAndKeepsEdit`: a fake failure shows the error banner with "Try again" and the preview is unchanged.
  - `backUnsaved_asksDiscard`, `discard_clearsStore`.
  - `singlePhoto_showsFiltersOnly`.
  - `takeAnother_returnsToCamera`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement the screens from the spec's editor wireframe. Selected thumbnails get a 3dp forest border, a check icon and `stateDescription = "Selected"`. `Exporter` is passed to the ViewModel through its factory so tests can swap in a fake.
- [ ] **Step 4:** Run → PASS. Manual emulator check: export a strip, open it in Photos, and compare it with the preview by eye.
- [ ] **Step 5:** Commit `feat(ui): strip editor, saving, sharing`.

### Task 12: Licences, accessibility pass, docs, device verification

**Files:**
- Create: `android/app/src/main/assets/licences/` (copy `CSSGRAM-LICENSE.txt`, `LUX-LICENSE.txt`, plus `NOTICES.txt` summarising the CC0 frames, Outfit OFL and the CSSgram/Lux credits from the `SOURCES.md` files), `ui/LicencesScreen.kt`
- Modify: `README.md` (add an "Android app" section: prerequisites, run, test), `PRODUCT.md` (one line noting the Android app)
- Test: `android/app/src/androidTest/java/com/capturo/app/ui/A11yTest.kt`

- [ ] **Step 1: Write failing tests:** `allClickablesHaveLabelsAnd48dp` (walk the semantics tree on the Camera and Editor screens: every node with OnClick has a non-empty contentDescription or text, and bounds of ≥ 48dp), `fontScale2_editorActionsReachable` (with `fontScale = 2f` density, "Save to gallery" can be scrolled to and is displayed), `licencesScreen_listsNotices`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement and fix any failures. Add `Screen.Licences`, reached from the camera's ⋮ "Licences" item, with back returning to Camera. Gate animations on `ANIMATOR_DURATION_SCALE`. **Step 4:** Run the full suite: `.\gradlew.bat testDebugUnitTest connectedDebugAndroidTest` → all PASS.
- [ ] **Step 5:** Manual checks, each recorded as emulator or physical: TalkBack walkthrough, gesture nav vs 3-button, Remove animations, API 29 emulator, and on a physical device rotation/mirroring/flash, plus memory during a 4-shot strip on a 12 MP+ camera (Android Studio profiler).
- [ ] **Step 6:** Commit `docs(android): licences, accessibility, run instructions`, then write the final report with these sections: works / how to run / tested (by category) / unverified.
