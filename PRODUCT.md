# Capturo

Free retro camera website. Users choose a single photo or a multi-shot photo strip, capture using a camera, customize the output, and download it. Existing photo uploads are excluded from the first release. Ready-made strip frames are available; manual customization remains planned.

Current scope: landing page with filter and frame demonstrations, FAQs, and a dedicated local camera page with single-photo, 3-photo strip, and 4-photo strip modes. Eleven filters remain editable after capture, including Retro 1977, Matte vintage, Silver screen, Old photo, Grunge vintage, and Disposable. Completed strips offer ten designs: three web-sourced retro frames, four signature frames, and three Chiikawa character frames. Previews and JPEG downloads share one renderer; grain, scratches, tint, and light leaks stay inside the photos. Three-second strip countdowns, cancellation, and retakes are available. Manual border/background/layout editing, custom captions, and date stamps remain future work. No accounts or server-side photo storage.

Architecture: Vue 3 + Vite frontend and Laravel 12 backend. Independently launched using `cd frontend; npm run dev` and `cd backend; php artisan serve`. Anime.js supplies purposeful motion. Images are processed locally in the browser.
