# DartReplay

[Open the replay studio](https://de4dm0use.github.io/darts-replay/)

Review a darts throw in a browser on your phone or computer. The initial six-second demo is an original 3D animation of three throws at treble 20. Try the three impact markers, then choose **Open video** to review your own clip.

## How to review a throw

1. Film from the side, keeping your shoulder, elbow, hand and follow-through in view. A high frame rate helps show the release.
2. Drag the timeline near the release. Use the two buttons beside Play to step a frame at a time. Choose a playback speed from 0.1× to 2×. The 0.1× setting steps through frames silently.
3. Use **Set in** and **Set out** to loop the part you want to study. **Loop** toggles repetition. The × button clears the range.
4. Choose **Add marker** to name a moment and add notes. Tap a marker to return to it, or use its menu to edit or delete it.
5. Zoom with + and −. Drag with **Pointer** to move around a zoomed image. Choose **Angle** and tap three points in order, with the joint in the middle. Angles describe the 2D view from the camera.
6. **Save frame** exports a full-resolution PNG including the drawing on that frame. The zoom level and player controls are excluded.

On a computer, press **?** for shortcuts. Use the left and right arrow keys for single frames, Shift with an arrow for ten frames and Space to play or pause.

## Privacy and playback

Video files stay in the browser. The app has no account, analytics, remote fonts or upload endpoint. GitHub Pages serves the public site files and sample video. Markers, notes and drawings live only in the current session. Save any stills you want to keep before switching clips or refreshing.

Use a format your browser supports. H.264 in MP4 is a good choice for sharing across devices. For local clips, a web worker reads the presentation timestamps from the file with Mediabunny. The frame counter starts at one. When timestamps are unavailable, an ≈ indicates estimated timing. Tap the fps number to set the source rate. The browser handles video decoding and seeking, so precision and codec support depend on the device.

## Development

Use Node 22 or newer. Run `npm ci`, `npm run build` and `npm test`. For the end-to-end checks, install Playwright Chromium and WebKit with `npx playwright install --with-deps chromium webkit` and run `npm run test:browser`. The tests serve the site on a temporary local port. With FFmpeg and libx264 installed, the tests also generate a portrait MOV that changes frame rate after one second. Set `TARGET` to a deployed URL ending in a slash to check that deployment.

The browser uses the built files in `assets/`. Commit them with changes to the source. Third-party notices and sources are in [licenses.txt](assets/licenses.txt).
