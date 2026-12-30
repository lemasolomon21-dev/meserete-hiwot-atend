const memoryStore = {
  ss_students: '[]',
  ss_attendance: '[]'
};

function safeGetItem(key) {
  try {
    return localStorage.getItem(key);
  } catch (_) {
    return memoryStore[key] || null;
  }
}

function safeSetItem(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (_) {
    memoryStore[key] = value;
    return false;
  }
}

function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatEthiopianDate(date = new Date()) {
  const months = [
    'መስከረም', 'ጥቅምት', 'ኅዳር', 'ታኅሣሥ', 'ጥር', 'የካቲት',
    'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜ'
  ];
  const weekdays = ['እሑድ', 'ሰኞ', 'ማክሰኞ', 'ረቡዕ', 'ሐሙስ', 'ዓርብ', 'ቅዳሜ'];

  const utcMidnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const addisDate = new Date(utcMidnight + 3 * 60 * 60 * 1000);
  const y = addisDate.getUTCFullYear();
  const m = addisDate.getUTCMonth() + 1;
  const d = addisDate.getUTCDate();

  const jdn =
    Math.floor((1461 * (y + 4800 + Math.floor((m - 14) / 12))) / 4) +
    Math.floor((367 * (m - 2 - 12 * Math.floor((m - 14) / 12))) / 12) -
    Math.floor((3 * Math.floor((y + 4900 + Math.floor((m - 14) / 12)) / 100)) / 4) +
    d - 32075;

  const ethEpoch = 1724221;
  const r = (jdn - ethEpoch) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const year = 4 * Math.floor((jdn - ethEpoch) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460);
  const month = Math.floor(n / 30) + 1;
  const day = (n % 30) + 1;
  const weekday = weekdays[date.getDay()];

  return `${weekday}፣ ${months[month - 1] || ''} ${day} ቀን ${year} ዓ.ም.`;
}

function getStudents() {
  try {
    const parsed = JSON.parse(safeGetItem('ss_students') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function saveStudents(students) {
  return safeSetItem('ss_students', JSON.stringify(students));
}

function getAttendance() {
  try {
    const parsed = JSON.parse(safeGetItem('ss_attendance') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function saveAttendance(records) {
  return safeSetItem('ss_attendance', JSON.stringify(records));
}

const dateElement = document.getElementById('today-date');
if (dateElement) {
  dateElement.textContent = formatEthiopianDate(new Date());
}

function updateDashboard() {
  const totalEl = document.getElementById('total-students');
  if (!totalEl) return;

  const students = getStudents();
  const attendance = getAttendance();
  const todayKey = getTodayKey();
  const todayRecords = attendance.filter((r) => r.date === todayKey);

  totalEl.textContent = String(students.length);
  document.getElementById('present-today').textContent = String(todayRecords.length);
  document.getElementById('absent-today').textContent = String(
    Math.max(0, students.length - todayRecords.length)
  );

  const recentList = document.getElementById('recent-list');
  if (todayRecords.length > 0) {
    recentList.innerHTML = todayRecords
      .slice(-5)
      .reverse()
      .map(
        (r) =>
          `<li>✅ <strong>${escapeHtml(r.name)}</strong> (${escapeHtml(r.id)}) - ${escapeHtml(r.time)}</li>`
      )
      .join('');
  }
}

updateDashboard();