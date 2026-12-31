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
  const ok = safeSetItem('ss_students', JSON.stringify(students));
  syncStudentsToCloud(students);
  return ok;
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

// --- Supabase Cloud Sync ---
const sbClient =
  window.supabase &&
  window.SUPABASE_CONFIG &&
  typeof window.SUPABASE_CONFIG.url === 'string' &&
  window.SUPABASE_CONFIG.url.startsWith('http') &&
  typeof window.SUPABASE_CONFIG.anonKey === 'string' &&
  window.SUPABASE_CONFIG.anonKey.trim().length > 0
    ? window.supabase.createClient(
        window.SUPABASE_CONFIG.url.trim(),
        window.SUPABASE_CONFIG.anonKey.trim()
      )
    : null;

async function syncStudentsToCloud(students) {
  if (!sbClient || !Array.isArray(students) || students.length === 0) return;
  const rows = students.map((s) => ({
    id: String(s.id),
    full_name: s.name || s.fullName || '',
    class_group: s.className || s.classGroup || '',
    phone: s.fatherPhone || s.motherPhone || s.phone || ''
  }));
  const { error } = await sbClient.from('students').upsert(rows, { onConflict: 'id' });
  if (error) console.warn('Students sync error:', error.message);
}

async function fetchStudentsFromCloud() {
  if (!sbClient) return null;
  const { data, error } = await sbClient
    .from('students')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) {
    console.warn('Students fetch error:', error.message);
    return null;
  }
  return data;
}

async function recordAttendanceCloud(studentId, ethDate, status = 'Present') {
  if (!sbClient) return;
  const { error } = await sbClient.from('attendance').upsert(
    {
      student_id: String(studentId),
      eth_date: String(ethDate),
      status
    },
    { onConflict: 'student_id,eth_date' }
  );
  if (error) console.warn('Attendance sync error:', error.message);
}

async function fetchAttendanceFromCloud() {
  if (!sbClient) return null;
  const { data, error } = await sbClient
    .from('attendance')
    .select('*')
    .order('recorded_at', { ascending: false });
  if (error) {
    console.warn('Attendance fetch error:', error.message);
    return null;
  }
  return data;
}

async function syncAllAttendanceToCloud() {
  const records = getAttendance();
  if (!sbClient) return { ok: false, reason: 'no_client', count: records.length };
  const students = getStudents();
  if (students.length > 0) await syncStudentsToCloud(students);

  for (const r of records) {
    await recordAttendanceCloud(r.id, r.date, r.status || 'Present');
  }
  return { ok: true, count: records.length };
}

async function pullCloudDataToLocal() {
  if (!sbClient) return;
  const [cloudStudents, cloudAttendance] = await Promise.all([
    fetchStudentsFromCloud(),
    fetchAttendanceFromCloud()
  ]);

  if (Array.isArray(cloudStudents) && cloudStudents.length > 0) {
    const localStudents = getStudents();
    const map = new Map(localStudents.map((s) => [String(s.id), s]));
    for (const row of cloudStudents) {
      const id = String(row.id);
      if (!map.has(id)) {
        map.set(id, {
          id,
          name: row.full_name || id,
          className: row.class_group || '',
          phone: row.phone || ''
        });
      }
    }
    safeSetItem('ss_students', JSON.stringify(Array.from(map.values())));
  }

  if (Array.isArray(cloudAttendance) && cloudAttendance.length > 0) {
    const studentMap = new Map(getStudents().map((s) => [String(s.id), s]));
    const localAtt = getAttendance();
    const merged = [...localAtt];

    for (const row of cloudAttendance) {
      const id = String(row.student_id);
      const date = String(row.eth_date);
      const exists = merged.some((r) => String(r.id) === id && String(r.date) === date);
      if (!exists) {
        const st = studentMap.get(id);
        merged.push({
          id,
          name: st ? st.name : id,
          className: st ? st.className : '',
          date,
          time: row.recorded_at
            ? new Date(row.recorded_at).toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit'
              })
            : '',
          status: row.status || 'Present'
        });
      }
    }
    safeSetItem('ss_attendance', JSON.stringify(merged));
  }
}

// --- Export Helpers (CSV & JSON) ---
function exportAttendanceCSV(records) {
  const headers = ['Student ID', 'Name', 'Class', 'Date', 'Time', 'Status'];
  const rows = records.map((r) => [
    r.id ?? '',
    r.name ?? '',
    r.className ?? '',
    r.date ?? '',
    r.time ?? '',
    r.status ?? 'Present'
  ]);
  const csv = [headers, ...rows]
    .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `attendance-${getTodayKey()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportBackupJSON() {
  const payload = {
    exportedAt: new Date().toISOString(),
    students: getStudents(),
    attendance: getAttendance()
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `meserete-hiwot-backup-${getTodayKey()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// --- Save UI (Scan / Reports) ---
function mountSaveControls() {
  const target =
    document.querySelector('.actions') ||
    document.querySelector('.report-actions') ||
    document.querySelector('main');
  if (!target || document.getElementById('save-attendance-bar')) return;

  const bar = document.createElement('div');
  bar.id = 'save-attendance-bar';
  bar.style.cssText =
    'display:flex;flex-wrap:wrap;gap:8px;margin:12px 0;align-items:center;';
  bar.innerHTML = `
    <button type="button" id="btn-save-cloud" class="btn btn-primary">💾 አቴንዳንስ Save (Cloud)</button>
    <button type="button" id="btn-export-csv" class="btn btn-secondary">📄 CSV አውርድ</button>
    <button type="button" id="btn-export-json" class="btn btn-secondary">📦 Backup JSON</button>
    <span id="save-feedback" style="font-size:0.9rem;"></span>
  `;
  target.appendChild(bar);

  const feedback = document.getElementById('save-feedback');

  document.getElementById('btn-save-cloud').addEventListener('click', async () => {
    feedback.textContent = 'እየተቀመጠ ነው...';
    const res = await syncAllAttendanceToCloud();
    feedback.textContent = res.ok
      ? `✅ ${res.count} መዝገቦች ወደ Cloud ተቀምጠዋል።`
      : '⚠️ Cloud አልተዋቀረም፤ በስልኩ (local) ተቀምጧል።';
  });

  document.getElementById('btn-export-csv').addEventListener('click', () => {
    exportAttendanceCSV(getAttendance());
    feedback.textContent = '✅ CSV ፋይል ወርዷል።';
  });

  document.getElementById('btn-export-json').addEventListener('click', () => {
    exportBackupJSON();
    feedback.textContent = '✅ Backup JSON ወርዷል።';
  });
}

// --- Reports: Show All Dates (Including Past Records) ---
function renderAllReports() {
  const container =
    document.getElementById('reports-list') ||
    document.getElementById('report-table-body') ||
    document.querySelector('table tbody');
  if (!container) return;

  const records = getAttendance().slice().reverse();
  if (records.length === 0) {
    container.innerHTML =
      container.tagName === 'TBODY'
        ? '<tr><td colspan="5">ገና ምንም የመገኘት መረጃ የለም።</td></tr>'
        : '<li class="empty-state">ገና ምንም የመገኘት መረጃ የለም።</li>';
    return;
  }

  if (container.tagName === 'TBODY') {
    container.innerHTML = records
      .map(
        (r) => `
        <tr>
          <td>${escapeHtml(r.id)}</td>
          <td>${escapeHtml(r.name)}</td>
          <td>${escapeHtml(r.className || '')}</td>
          <td>${escapeHtml(r.date)} (${escapeHtml(r.time || '')})</td>
          <td>${escapeHtml(r.status || 'Present')}</td>
        </tr>`
      )
      .join('');
  } else {
    container.innerHTML = records
      .map(
        (r) =>
          `<li>📅 <strong>${escapeHtml(r.date)}</strong> • ${escapeHtml(r.name)} (${escapeHtml(r.id)}) - ${escapeHtml(r.status || 'Present')}</li>`
      )
      .join('');
  }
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
  if (todayRecords.length > 0 && recentList) {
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

(async () => {
  await pullCloudDataToLocal();
  updateDashboard();
  renderAllReports();
  mountSaveControls();
})();
