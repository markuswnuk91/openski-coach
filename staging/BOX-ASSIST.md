# Optional person-box assistance (staging only)

This is the follow-up to the [EPFL person-box research](../benchmarks/epfl/PERSON-BOX.md). In the current experiment the automatic PoseNet/subject path remains the sole source of poses and all KPI/coaching scores. Optional NanoDet detections are associated only with an already confirmed pose. Supplemental geometry is stored separately as `aux` and is consumed only by the focus preview and visual overlay; `focus.box`, `focus.crop`, pose points, samples, segment identity, scores and coaching are unchanged. No box is provided when the pose is missing. Ambiguous detections are rejected; a previously observed box may be transformed relative to a current confirmed pose for at most 650 ms, marked with a dashed outline; a fresh missed detection clears reuse. The crop expands to include all sufficiently confident visible body points and shrinks slowly. It cannot infer missing limbs or identify a skier independently of the confirmed pose.

Turn on **Optional: Personenbox für stabileren Ausschnitt** before selecting a video, or enable it and re-run analysis. No manual marks/tap. The worker is loaded lazily, makes at most approximately 2.2 detector observations/s in continuous tracking, with immediate new-segment acquisition; a failure stops only the optional detector and the usual analysis continues. About 15 MB model/runtime download the first time, no video leaves the browser.

## Local browser check

Both runs use the same video, same sampling plan and original PoseNet pipeline:
- Cerkno rear clip, 20/20 samples, 21 pose model calls in both modes, identical displayed metrics/coverage and coaching; 5 direct detector confirmations, 15 pose-followed display boxes.
- EPFL front clip (10.72 s), 85/85 samples, 136 pose model calls both modes, identical displayed quality/coverage (84% visible driver and 71% with a visible metric), no overall score available in either. 16 direct detector confirmations, 37 pose-followed display boxes, 21 independent detector calls. Unlike the independent tracker experiment, analysis did not stop after 40 samples.
- Eleven automated test groups passed including immutable pose input, rejection of a different box, no reuse across segments or fresh misses, and crop containment of visible keypoints. No Android performance claim or validation of biomechanical accuracy.

## Provenance

- OpenCV Zoo NanoDet-Plus 2022nov, [model source and license](https://github.com/opencv/opencv_zoo/tree/main/models/object_detection_nanodet), Apache-2.0; `box-nanodet.onnx`, SHA-256 `4b82da9944b88577175ee23a459dce2e26e6e4be573def65b1055dc2d9720186`, local copy. [License](NANODET-LICENSE.txt).
- ONNX Runtime Web 1.22.0, single-thread WASM, [project](https://github.com/microsoft/onnxruntime/tree/v1.22.0), MIT, [license](ONNX-LICENSE.txt) and [third-party notices](ONNX-THIRD-PARTY-NOTICES.txt). Only the WASM distribution files required for this optional worker are included.
- Private EPFL archives, clips and label data are not included.

Do not promote to stable until the owner has reviewed the experiment and the additional resource cost.
