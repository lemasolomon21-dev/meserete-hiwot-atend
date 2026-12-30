const statusBanner = document.getElementById('scan-status');
const scannedList = document.getElementById('scanned-list');
const startBtn = document.getElementById('start-btn');
const stopBtn = document.getElementById('stop-btn');

let html5QrCode = null;
let lastScannedCode = '';
let lastScanTime = 0;

function showStatus(message, type) {
  statusBanner.textContent = message;
  statusBanner.className = `status-banner status-${type}`;
}

function playBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    gain.gain.value = 0.1;
    osc.start();
    setTimeout(() => osc.stop(), 140);
  } catch (_) {}
}

function renderTodayScanned() {
  const todayKey = getTodayKey();
  const todayRecords = getAttendance().filter((r) => r.date === todayKey);

  if (todayRecords.length === 0) {
    scannedList.innerHTML = '<li class="empty-state">ገና ማንም አልተመዘገበም።</li>';
    return;
  }

  scannedList.innerHTML = todayRecords
    .slice()
    .reverse()
    .map(
      (r) =>
        `<li>✅ <strong>${escapeHtml(r.name)}</strong> (${escapeHtml(r.id)}) • ${escapeHtml(r.className)} - ${escapeHtml(r.time)}</li>`
    )
    .join('');
}

function recordAttendance(studentId) {
  const code = String(studentId || '').trim();
  const student = getStudents().find((s) => s.id === code);

  if (!student) {
    showStatus(`❌ "${code}" የተባለ የተመዘገበ ተማሪ አልተገኘም።`, 'error');
    return;
  }

  const now = new Date();
  const todayKey = getTodayKey();
  const timeStr = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const attendance = getAttendance();

  if (attendance.some((r) => r.id === student.id && r.date === todayKey)) {
    showStatus(`⚠️ ${student.name} (${student.id}) ዛሬ ቀድሞ ተመዝግቧል።`, 'warn');
    return;
  }

  attendance.push({
    id: student.id,
    name: student.name,
    className: student.className,
    date: todayKey,
    time: timeStr,
    status: 'Present'
  });

  saveAttendance(attendance);
  playBeep();
  showStatus(`✅ ${student.name} (${student.id}) በሰዓቱ ተመዝግቧል!`, 'success');
  renderTodayScanned();
}

async function startScanner() {
  if (html5QrCode) return;
  if (typeof Html5Qrcode === 'undefined') {
    showStatus('የQR ስካነር ላይብረሪ አልተጫነም። ኢንተርኔት ያረጋግጡ።', 'error');
    return;
  }

  html5QrCode = new Html5Qrcode('reader');
  try {
    await html5QrCode.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 230, height: 230 } },
      (decodedText) => {
        const now = Date.now();
        if (decodedText === lastScannedCode && now - lastScanTime < 3000) return;
        lastScannedCode = decodedText;
        lastScanTime = now;
        recordAttendance(decodedText);
      },
      () => {}
    );
    startBtn.disabled = true;
    stopBtn.disabled = false;
  } catch (_) {
    showStatus('ካሜራ መክፈት አልተቻለም። በ HTTPS ወይም localhost ላይ መሆኑን ያረጋግጡ።', 'error');
    html5QrCode = null;
  }
}

async function stopScanner() {
  if (!html5QrCode) return;
  await html5QrCode.stop();
  await html5QrCode.clear();
  html5QrCode = null;
  startBtn.disabled = false;
  stopBtn.disabled = true;
}

startBtn.addEventListener('click', startScanner);
stopBtn.addEventListener('click', stopScanner);
renderTodayScanned();