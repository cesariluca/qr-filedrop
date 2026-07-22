(() => {
  const startBtn = document.getElementById('start-btn');
  const cameraError = document.getElementById('camera-error');
  const scanCard = document.getElementById('scan-card');
  const video = document.getElementById('camera-preview');
  const progressFill = document.getElementById('progress-fill');
  const progressBar = document.getElementById('progress-bar');
  const progressText = document.getElementById('progress-text');
  const progressPct = document.getElementById('progress-pct');
  const restartBtn = document.getElementById('restart-btn');
  const doneCard = document.getElementById('done-card');
  const doneText = document.getElementById('done-text');
  const saveLink = document.getElementById('save-link');

  // Decoding at full camera resolution is unnecessarily slow for jsQR;
  // downscaling keeps decode time low while still resolving fine QR modules.
  const DECODE_WIDTH = 640;

  let stream = null;
  let collector = new QRFileProtocol.FrameCollector();
  let rafId = null;
  let decodeCanvas = document.createElement('canvas');
  let decodeCtx = decodeCanvas.getContext('2d', { willReadFrequently: true });

  function resetUI() {
    progressFill.parentElement.classList.remove('done');
    progressFill.style.width = '0%';
    progressText.textContent = 'Waiting for first frame…';
    progressPct.textContent = '0%';
    scanCard.classList.remove('hidden');
    doneCard.classList.add('hidden');
  }

  function updateProgress() {
    if (!collector.meta) {
      progressText.textContent = 'Waiting for first frame…';
      return;
    }
    const pct = Math.round((collector.receivedCount / collector.meta.chunkCount) * 100);
    progressFill.style.width = `${pct}%`;
    progressPct.textContent = `${pct}%`;
    progressText.textContent = `${collector.meta.fileName}: ${collector.receivedCount} / ${collector.meta.chunkCount} chunks`;
  }

  function decodeLoop() {
    if (!stream) return;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      const scale = DECODE_WIDTH / video.videoWidth;
      const w = DECODE_WIDTH;
      const h = Math.round(video.videoHeight * scale);
      if (decodeCanvas.width !== w || decodeCanvas.height !== h) {
        decodeCanvas.width = w;
        decodeCanvas.height = h;
      }
      decodeCtx.drawImage(video, 0, 0, w, h);
      const imageData = decodeCtx.getImageData(0, 0, w, h);
      const result = jsQR(imageData.data, w, h, { inversionAttempts: 'dontInvert' });
      if (result && result.data) {
        try {
          const isNew = collector.ingest(result.data);
          if (isNew) updateProgress();
        } catch (e) {
          // malformed/partial decode from a bad frame — ignore and keep scanning
        }
        if (collector.isComplete()) {
          finish();
          return;
        }
      }
    }
    rafId = requestAnimationFrame(decodeLoop);
  }

  function finish() {
    cancelAnimationFrame(rafId);
    stopCamera();
    try {
      const { fileName, bytes } = collector.assemble();
      const blob = new Blob([bytes]);
      const url = URL.createObjectURL(blob);
      saveLink.href = url;
      saveLink.download = fileName;
      doneText.textContent = `${fileName} received (${bytes.length.toLocaleString()} bytes) and verified.`;
      scanCard.classList.add('hidden');
      doneCard.classList.remove('hidden');
    } catch (e) {
      progressText.textContent = `Transfer failed: ${e.message}. Tap Restart and try again.`;
      progressBar.classList.remove('done');
    }
  }

  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  }

  async function startCamera() {
    cameraError.classList.add('hidden');
    collector = new QRFileProtocol.FrameCollector();
    resetUI();
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      });
      video.srcObject = stream;
      await video.play();
      rafId = requestAnimationFrame(decodeLoop);
    } catch (e) {
      scanCard.classList.add('hidden');
      cameraError.textContent =
        `Couldn't access the camera (${e.message}). Make sure you allowed camera access ` +
        `and that this page is loaded over HTTPS (or localhost).`;
      cameraError.classList.remove('hidden');
    }
  }

  startBtn.addEventListener('click', startCamera);
  restartBtn.addEventListener('click', startCamera);
})();
