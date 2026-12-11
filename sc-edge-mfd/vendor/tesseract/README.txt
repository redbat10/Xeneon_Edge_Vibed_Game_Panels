Text reader for the SCAN buttons (refinery order and inventory scans). Runs inside the panel page; nothing goes online.
- tesseract.min.js, worker.min.js: tesseract.js 7.0.0 (github.com/naptha/tesseract.js), Apache-2.0: LICENSE-tesseract.js
  (bundled helpers listed in *.LICENSE.txt: buffer, ieee754, regenerator-runtime, zlib.js - MIT/BSD).
- tesseract-core-simd-lstm.wasm.js: tesseract.js-core 7.0.0 (github.com/naptha/tesseract.js-core), Apache-2.0: LICENSE-tesseract.js-core
- eng.traineddata: Tesseract English model, fast version (github.com/tesseract-ocr/tessdata_fast), Apache-2.0: LICENSE-tessdata_fast
Downloaded 2026-12-09 with: npm pack tesseract.js@7.0.0 tesseract.js-core@7.0.0 ; curl -L tessdata_fast/raw/main/eng.traineddata
SHA-256: tesseract.js-7.0.0.tgz 9a93bf51c3387f945d10a24bf8b3a4bf2e45c7c7161b8242aafbaf9d3c4b606a
         tesseract.js-core-7.0.0.tgz ba584355515eaff877552022853c0e71f2cb70466e759d1d6940484929718ee0
         eng.traineddata 7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2
