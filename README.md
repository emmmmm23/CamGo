# Capturo

A browser-first retro photo booth with a responsive landing page, live filter and frame-color demonstrations, and a dedicated camera page. Capture a single photo or a timed 3-photo or 4-photo strip and download it locally as a JPEG. The full frame/layout editor remains planned.

## Stack

- `frontend/`: Vue 3 single-file components, Vite, Anime.js.
- `backend/`: Laravel 12 (compatible with the installed PHP 8.2).
- Camera access and image processing run in the browser. No photo-upload endpoint exists.

## Start development

Open two terminals from the project folder.

Frontend:

```powershell
cd frontend
npm run dev
```

Open http://127.0.0.1:5174.

Backend:

```powershell
cd backend
php artisan serve
```

Laravel serves http://127.0.0.1:8001, configured by `SERVER_PORT` in `backend/.env`. These ports avoid the existing development project on 5173 and 8000. Vite proxies `/api` to Laravel; `/api/health` returns a simple health response.

Dependencies are installed. On another machine, run `npm install` in `frontend/` and `composer install` in `backend/`. Copy `backend/.env.example` to `backend/.env` if missing and run `php artisan key:generate`. Node 22.12+ and PHP 8.2+ are required.

## Verify

```powershell
cd frontend
npm run build
```

```powershell
cd backend
php artisan test
```

## Notes

- Open the camera page at `http://127.0.0.1:5174/#camera` or use a landing-page camera button. A selected landing-page filter carries over.
- Camera permission is requested only after clicking **Enable camera**. Camera tracks stop when leaving the camera page or exiting the page.
- Camera access requires localhost or HTTPS. The full frame/layout editor remains planned.
- Eleven filters are available before and after capture: Original, Warm vintage, Black & white, Sepia, Faded film, Retro 1977, Matte vintage, Silver screen, Old photo, Grunge vintage, and Disposable. The textured effects add seeded grain, scratches, vignettes, or light leaks. Original captures stay in memory until retake or exit so changing filters never stacks effects. Downloads are JPEGs at the camera’s full resolution; front-camera photos are mirrored as previewed, rear-camera photos are not. On phones the camera page is camera-first: viewfinder and shutter fill the first screen, and filters and strip designs scroll sideways below. **Flip** appears when a device has more than one camera, and **Share** opens the native share sheet where the browser can share files. Browsers without Canvas filter support can still save Original photos. Filter references and the CSSgram MIT licence are in `frontend/public/assets/filters/`.
- Choose Single photo, 3-photo strip, or 4-photo strip above the viewfinder (default: four photos). Strips use a three-second countdown before each take, apply the same filter to every photo, and download together with a cream border. Cancel session discards an unfinished strip; One more take starts over after a completed capture.
- After a strip is captured, use **Strip designs** to choose Pinned instant, Vintage postage, Golden cinema, Classic cream, Sweetheart, Midnight, Meadow, Chiikawa picnic, Hachiware sky, or Usagi sunshine. **Filters** changes the photos while preserving the selected frame. The full preview, design thumbnails, and downloaded image use the same rendering. Frame and character artwork sources, adaptation notes, and licences are recorded in `frontend/public/assets/strip-designs/SOURCES.md`.
- The camera page runs in three steps: **Choose** (one format picker: Single, Strip 3/4, Grid 4, Row 3/4), **Shoot** (3-second countdown ring, capture flash, and a tray that fills with each shot; Space starts, Esc cancels), and **Finish** (Frames / Filters / Layout tabs). **Effects** (beside SNAP) opens a grid over the viewfinder with a live preview of every filter on your own camera; tap one to use it and return to the camera (Esc closes it). After the shoot, Effects shows the same grid on your photo. The camera page is a full-screen booth and never scrolls: Layout (left of SNAP) opens a chooser for Single, Strip, Grid, or Row, and in Finish the editing card scrolls on its own. Swipe the preview or press ← → to change filters, and hold **Hold to compare** to see the unfiltered photos. Layout can still change after the shoot because the originals are kept; artwork frames (Pinned instant, Vintage postage, Golden cinema) fit vertical strips only, so other layouts switch to Classic cream. One more take asks for a second tap if the result hasn't been downloaded or shared. On phones the preview and actions stay pinned while you scroll the editing options. Downloads are named `capturo-<design>-<strip|grid|row>.jpg`.
- **Motion clip** (any layout, off by default): pressing SNAP starts one silent recording that runs through every countdown and shot and past the last still — two seconds for a single photo, one for strips (about 5 s for a single photo, 10 s for three shots, 13 s for four). The saved video is a timelapse of that session fitted to about 5.5 seconds (a single photo’s ~5-second clip stays real time; roughly 1.8× for three shots, 2.4× for four), made by replaying the recording quickly into a fresh one in the browser; if that pass fails, the real-time clip is saved instead. Single photos get a three-second countdown when it's on. The photo appears first; when done, **Save image** and **Save video** sit side by side (Save video reads "Saving video…" for the second it takes), and **Play clip** plays it over the print. The clip is recorded in the browser through a canvas, so it carries the still's filter, texture, and mirroring; it is MP4 where the browser can record it, otherwise WebM, with a matching file extension. No microphone is requested and nothing is uploaded. If recording is unsupported or fails, the photo is kept and a short note says the video is unavailable. Retake discards the clip. Frames and captions stay on the photo only. To stay smooth on budget phones, clips record at 640 px wide (480 px on phones with four or fewer cores or 4 GB or less memory) and skip frames whenever drawing falls behind, so the countdown and photo timing never wait on the video.
- **Edit caption** (Finish, strips only) replaces the frame's built-in line with your own text, up to 60 characters; leave it blank for no caption, or choose **Use frame text** to go back. The caption survives changes of frame, filter, layout, and date stamp, and resets on the next capture.
- Filter suggestions (decision support): after a strip is captured, each design shows 2–3 suggested filters with a one-line reason, and the Filters tab lists them first with a **Suggested** badge. `frontend/src/filterRecommendations.js` scores all 11 filters per design on tone (40%), era (20%), texture fit (20%) and shared mood (20%); filters scoring under 0.5 are not suggested. Suggestions never apply automatically.
- Run camera lifecycle and export checks with `cd frontend; npm test`. Hardware and export parity still need verification in target browsers.
- The front page uses bundled Unsplash sample images. Sources are documented in `frontend/public/assets/SOURCES.md`.
- Anime.js entrance and frame interactions respect reduced-motion preferences.
- Development servers are for local use. Production requires a built frontend and a properly configured Laravel host with `public/` as its document root and `APP_DEBUG=false`.
