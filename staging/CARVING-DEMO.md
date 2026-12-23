# Carving demo: media and cached analysis
The 30-second phone video is published with permission for OpenSkiCoach only (see CREDITS.txt). Its two byte ranges reconstruct the exact validated WebM. No audio or original recording metadata is included.

- `carving-demo.part-00` and `carving-demo.part-01`: join in that order.
- `carving-demo-poses.json`: actual raw pose observations, timestamps, confidence, tracking crop and segment data from the default pipeline, plus media SHA-256, dimensions and sampling plan. No scores are baked into the file.
- Selecting the demo normally loads these observations and runs the same temporal post-processing, biomechanics, scoring and coaching as a completed user analysis; it does not run inference.
- To regenerate after changing the pose/tracking pipeline, open staging with `?prepare-demo=1`, click **Carving-Beispiel laden**, wait for the real analysis, and click **Carving-Demodaten exportieren**. Replace only the named JSON and run `npm test`. The export is restricted to this fixed demo, not user uploads.
- The normal **Analysieren** button still reruns inference if desired. All user-uploaded videos are analyzed as before.
- Future standalone builds embed the matching demo bytes and observation data. Promotion is a separate release decision.
