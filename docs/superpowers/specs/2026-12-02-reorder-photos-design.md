# Reorder photos in a strip — short design

**Intent.** After a 3- or 4-photo strip prints, let people change the order of their photos without retaking them. (Extra takes and picking which ones go on the strip come later, as a separate feature.)

**Goals.** A "Reorder photos" section of numbered cards (1st, 2nd, 3rd, 4th), each with ↑ / ↓ buttons that move that photo one place earlier or later. The print updates right away with the current frame, filter, layout, date stamp and caption.

**Non-goals.** Drag and drop. Picking photos from extra takes. Reordering a single photo, which has nothing to reorder.

**Anti-goals.** Reordering must never reshoot, lose a photo, or reset the chosen frame, filter or caption.

**Approaches considered.**
1. ↑ / ↓ buttons on each card (**picked**, matches the reference screenshot): obvious, works by tapping and keyboard.
2. Tap two photos to swap them: cleaner, but people won't find it without a hint.
3. Drag and drop: fiddly on phones, clashes with the stage's swipe and hold gestures, and still needs buttons as a fallback.

**How.**
- `useCamera.js`: new `moveShot(from, to)` swaps the two frame regions inside the captured strip canvas, then reprints through `selectStripDesign(current)`. That is the same path a frame change uses, so the filter, layout, previews and errors all keep working. The comparison cache key gains an order counter so hold-to-compare shows the new order.
- `CameraPage.vue`: the existing **Layout** tab ("Arrange your photos") gets a "Reorder photos" section below the layout cards. The cards reuse `shotThumbs`, which are swapped in step. The first card's ↑ and the last card's ↓ are disabled, and every button is disabled while the print is saving. Each button has an aria-label such as "Move photo 2 earlier".
- The Motion Clip stays as recorded.

**Left to the builder.** Exact card styling, following the existing `format-card` look.

**Revision (same day).** The user asked for drag instead of arrow buttons. Cards are now dragged onto a slot (anime.js lift, FLIP spring into place). Tap a photo and then its new slot is the single-pointer alternative WCAG 2.2 asks for, and arrow keys move a focused photo. `moveShot(from, to)` now moves a photo to any slot, and the others shift over.
