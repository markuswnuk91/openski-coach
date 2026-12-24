# OpenSkiCoach

**Train smarter. Ski better.**

**[🚀 Try OpenSkiCoach](https://markuswnuk91.github.io/openski-coach/) · [🧪 Try Staging](https://markuswnuk91.github.io/openski-coach/staging/)**

A browser-based, experimental ski-video analysis and coaching project. Select a ski clip (up to two minutes) or try a bundled example. The clip is processed on your own device, not uploaded to an analysis server. GitHub serves the website and may process ordinary technical access data.

- **Stable demo:** [OpenSkiCoach](https://markuswnuk91.github.io/openski-coach/) — v0.9.1, with the approved 30-second Carving example and instantly restored pose analysis. No experimental tracking changes were promoted.
- **Staging:** [OpenSkiCoach Staging](https://markuswnuk91.github.io/openski-coach/staging/) — experimental development UI, running the modular source code directly. It shares the public Pages site but is clearly labelled and separate from the stable entry point. Do not rely on experimental results for safety decisions.

## Contributing

Start with [CONTRIBUTING.md](CONTRIBUTING.md) and [architecture and contracts](docs/ARCHITECTURE.md).

```text
src/
  tracking/      pose engine and worker, subject/ROI tracking, temporal bridging
  biomechanics/ joint angles, image-plane ski geometry, turn metrics
  scoring/       rhythm and symmetry, technique and movement indicators
  coaching/      feedback and drill recommendations
  web/           dashboard integration and asset bootstrap
staging/         browser entry point for modular development
tests/           deterministic existing regression tests
assets/          frozen v08 asset seed with third-party vendor code/model/media
index.html       generated stable, standalone release (do not hand-edit)
build-stable.mjs reproducible stable bundler (run only when promoting a tested revision)
```

Local development (Node.js 22+ and Python 3; no npm dependencies required):

```sh
npm test
npm run serve
```

Open `http://localhost:8000/staging/`. Source edits are reflected after refresh; use a local HTTP server, not a file:// URL. The stable website is generated as a self-contained analysis snapshot; the new high-quality Carving example loads its fixed video and cached pose data on demand. Existing offline analysis and the older bundled examples remain available. Staging loads its pinned assets and independent ES modules over HTTP and keeps video decoding and analysis entirely in the browser.

## Deployment

The public GitHub Pages site serves `main` from its root. Stable `index.html` and `staging/index.html` are separate entry points. Stable is a frozen bundle of the approved source and assets. The Carving demo uses shared immutable media parts and cached observations under staging/; their SHA-256 is validated and these files must be kept unchanged for this release. The v0.9.1 selective promotion is reproducible by checking out 3667370 into a separate worktree, applying [the release patch](stable-v0.9.1.patch), and running npm run build:stable. Do not promote the experimental tracking tools until explicitly approved. To generate a stable release after testing, run `npm run build:stable` (uses pinned esbuild 0.25.12 only at build time), then review and commit the generated `index.html`. The `develop` branch is the development baseline for future feature branches. Automated branch-specific staging deployment, required CI/reviews and promotion are the next step; they are not yet enforced.

## Analysis performance

The default analysis retains the original temporal sampling (8 Hz for short clips, 5 Hz past 45 seconds) and the original crop resolution. On compatible hardware, the worker can execute the same PoseNet model using WebGL/GPU; it uses WASM otherwise, and retries the current observation on WASM if the graphics context fails. Actual speed depends on the device and video codec. The optional Fast mode uses 4 Hz for clips longer than 20 seconds, smaller model inputs and a longer cooldown for expensive tile searches when no track is established. It can miss quick movements and distant subjects; keep the default for maximum detail. Progress includes a rolling time estimate and inference count. All calculations remain local.

## Experimental coaching and benchmark

The promoted stable release and staging include automatic view/evidence checks, six projected image-geometry metrics, comparable candidate turn intervals, and a prioritized coaching suggestion. The original image-signal score remains available as a provisional score when perspective cannot be confirmed but sufficient alternating observations exist. No new pose inference passes or mandatory markers are required.

The [EPFL Ski2DPose benchmark](benchmarks/epfl/README.md) provides reproducible scripts and aggregate baseline results on 152 annotated validation images and one held-out video. It documents substantial current tracking and angle-estimation limitations and distinguishes independent-image acquisition, an annotation-crop diagnostic and temporal tracking. Dataset images, annotations and video are not included; download them privately from the original source if permitted. This benchmark does **not** validate ski-skill scores or physical biomechanics.

## Measurement limitations

The current technique scores are exploratory 2D indicators, not a validated assessment of general ski skill. The app deliberately withholds estimates when insufficient reliable data are available. True edging angle, ground forces, slope-relative geometry and pressure percentages require additional evidence. The demo pose fixture is model-generated, not human-labelled ground truth. Future benchmark datasets should quantify tracking coverage, accuracy, identity switches and agreement with instructor annotations.

## Licensing, privacy & safety

Third-party assets retain their respective licenses; see [CREDITS.txt](CREDITS.txt) and [APACHE-2.0.txt](APACHE-2.0.txt). Original OpenSkiCoach software is released under [Apache-2.0](LICENSE); third-party assets are excluded from that grant. See [Third-party notices](THIRD_PARTY_NOTICES.txt) for the audited runtime components and media license information. By contributing, you confirm that you have the right to submit your changes under Apache-2.0. Do not commit private ski videos, access tokens, or unlicensed datasets. Read the public [legal notice, privacy policy and safety/ liability information](https://markuswnuk91.github.io/openski-coach/rechtliches.html). Scores and advice are experimental; no guarantee of accuracy, completeness or fitness for purpose is made, and mandatory legal rights remain unaffected.

