(() => {
  const fileInput = document.getElementById('file-input');
  const fileInfo = document.getElementById('file-info');
  const playerCard = document.getElementById('player-card');
  const canvas = document.getElementById('qr-canvas');
  const ctx = canvas.getContext('2d');
  const frameStatus = document.getElementById('frame-status');
  const loopStatus = document.getElementById('loop-status');
  const chunkSizeInput = document.getElementById('chunk-size');
  const chunkSizeLabel = document.getElementById('chunk-size-label');
  const intervalInput = document.getElementById('frame-interval');
  const intervalLabel = document.getElementById('interval-label');
  const stopBtn = document.getElementById('stop-btn');

  let frames = null;
  let frameIndex = 0;
  let loopCount = 0;
  let timerId = null;
  let currentFile = null;

  const CELL_SIZE = 6; // px per QR module; keeps even version-30+ codes crisp

  function drawFrame(frameString) {
    const qr = qrcode(0, 'M');
    qr.addData(frameString, 'Byte');
    qr.make();
    const modules = qr.getModuleCount();
    const size = modules * CELL_SIZE;
    canvas.width = size;
    canvas.height = size;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#000000';
    for (let r = 0; r < modules; r++) {
      for (let c = 0; c < modules; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(c * CELL_SIZE, r * CELL_SIZE, CELL_SIZE, CELL_SIZE);
      }
    }
  }

  function tick() {
    if (!frames) return;
    drawFrame(frames[frameIndex]);
    frameStatus.textContent = `Frame ${frameIndex + 1} / ${frames.length}`;
    frameIndex++;
    if (frameIndex >= frames.length) {
      frameIndex = 0;
      loopCount++;
      loopStatus.textContent = `Loop ${loopCount}`;
    }
  }

  function startPlayback() {
    stopPlayback();
    frameIndex = 0;
    loopCount = 0;
    loopStatus.textContent = 'Loop 0';
    tick();
    timerId = setInterval(tick, Number(intervalInput.value));
  }

  function stopPlayback() {
    if (timerId) clearInterval(timerId);
    timerId = null;
  }

  function rebuildFrames() {
    if (!currentFile) return;
    const reader = new FileReader();
    reader.onload = () => {
      const bytes = new Uint8Array(reader.result);
      const chunkSize = Number(chunkSizeInput.value);
      frames = QRFileProtocol.buildFrames(bytes, currentFile.name, chunkSize);

      const totalSeconds = (frames.length * Number(intervalInput.value)) / 1000;
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = Math.round(totalSeconds % 60);
      fileInfo.textContent =
        `${currentFile.name} — ${bytes.length.toLocaleString()} bytes, ` +
        `${frames.length} QR frames, ~${minutes}m ${seconds}s per full loop`;

      playerCard.classList.remove('hidden');
      startPlayback();
    };
    reader.readAsArrayBuffer(currentFile);
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (!file) return;
    currentFile = file;
    rebuildFrames();
  });

  chunkSizeInput.addEventListener('input', () => {
    chunkSizeLabel.textContent = chunkSizeInput.value;
  });
  chunkSizeInput.addEventListener('change', rebuildFrames);

  intervalInput.addEventListener('input', () => {
    intervalLabel.textContent = intervalInput.value;
    if (timerId) {
      clearInterval(timerId);
      timerId = setInterval(tick, Number(intervalInput.value));
    }
  });

  stopBtn.addEventListener('click', () => {
    stopPlayback();
    playerCard.classList.add('hidden');
    fileInput.value = '';
    currentFile = null;
    frames = null;
  });
})();
