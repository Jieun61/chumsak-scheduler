// ------------------------------------------------------------------
// 화면(프론트엔드) 로직입니다. 서버(server.js)에 데이터를 요청하고,
// 받은 데이터로 화면을 그려주는 역할만 합니다.
// ------------------------------------------------------------------

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

let state = {
  token: localStorage.getItem('token') || null,
  me: null,
  activeTab: 'all',
};

// ---------- 서버와 통신하는 공통 함수 ----------
async function api(path, method = 'GET', body) {
  const headers = { 'Content-Type': 'application/json' };
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  const res = await fetch(path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '오류가 발생했어요.');
  return data;
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.add('hidden'), 2200);
}

// ---------- 로그인 화면 ----------
const loginView = document.getElementById('loginView');
const mainView = document.getElementById('mainView');

document.getElementById('loginBtn').addEventListener('click', doLogin);
document.getElementById('pinInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doLogin();
});
document.getElementById('nameInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doLogin();
});

// 로그인 방식:
// 1) 먼저 "로그인"을 시도해요 (이름을 입력했으면 이름+비번 둘 다 확인, 안 입력했으면 비번만 확인)
// 2) 이름을 입력했는데 로그인이 실패하면 -> "처음 가입(비밀번호 정하기)"을 시도해요
//    (단, 총괄관리자가 미리 등록해둔 이름일 때만 가입이 성공해요)
async function doLogin() {
  const name = document.getElementById('nameInput').value.trim();
  const pin = document.getElementById('pinInput').value.trim();
  const errBox = document.getElementById('loginError');
  errBox.textContent = '';

  if (!/^\d{4}$/.test(pin)) {
    errBox.textContent = '비밀번호는 숫자 4자리로 입력해주세요.';
    return;
  }

  try {
    const result = await api('/api/login', 'POST', name ? { name, pin } : { pin });
    finishLogin(result);
    return;
  } catch (loginErr) {
    if (!name) {
      errBox.textContent = loginErr.message;
      return;
    }
    try {
      const result = await api('/api/signup', 'POST', { name, pin });
      finishLogin(result);
    } catch (signupErr) {
      errBox.textContent = signupErr.message;
    }
  }
}

function finishLogin(result) {
  state.token = result.token;
  state.me = result.teacher;
  localStorage.setItem('token', state.token);
  enterApp();
}

document.getElementById('logoutBtn').addEventListener('click', () => {
  localStorage.removeItem('token');
  state = { token: null, me: null, activeTab: 'all' };
  mainView.classList.add('hidden');
  loginView.classList.remove('hidden');
  document.getElementById('nameInput').value = '';
  document.getElementById('pinInput').value = '';
});

// ---------- 앱 진입 ----------
async function enterApp() {
  try {
    state.me = await api('/api/me');
  } catch (e) {
    localStorage.removeItem('token');
    state.token = null;
    return;
  }
  loginView.classList.add('hidden');
  mainView.classList.remove('hidden');
  document.getElementById('meName').textContent = state.me.name;
  document.getElementById('meRoleBadge').textContent = state.me.role === 'admin' ? '(관리자)' : '';

  const isAdmin = state.me.role === 'admin';
  document.getElementById('tabRequests').classList.toggle('hidden', !isAdmin);
  document.getElementById('tabManage').classList.toggle('hidden', !isAdmin);

  setupTabs();
  switchTab('all');
}

function setupTabs() {
  document.querySelectorAll('#tabs button').forEach((btn) => {
    btn.onclick = () => switchTab(btn.dataset.tab);
  });
}

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('#tabs button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  ['all', 'mine', 'records', 'requests', 'manage', 'settings'].forEach((t) => {
    document.getElementById('panel-' + t).classList.toggle('hidden', t !== tab);
  });
  if (tab === 'all') renderAllClasses();
  if (tab === 'mine') renderMyClasses();
  if (tab === 'records') renderRecords();
  if (tab === 'requests') renderRequests();
  if (tab === 'manage') renderManage();
  if (tab === 'settings') renderSettings();
}

// ---------- 공통: 수업 카드 하나 그리기 ----------
function classCardHTML(cls, { showActions }) {
  const teacherChips = cls.teachers.length
    ? cls.teachers
        .map((t) => {
          const cls2 = ['teacher-chip'];
          if (t.isResponsible) cls2.push('responsible');
          if (t.status === 'pending') cls2.push('pending');
          const suffix = t.isResponsible ? 'T' : '';
          const tag = t.status === 'pending' ? ' (대기중)' : '';
          return `<span class="${cls2.join(' ')}">${escapeHTML(t.name)}${suffix}${tag}</span>`;
        })
        .join('')
    : '<span style="color:#adb5bd;font-size:12px;">아직 배정된 첨삭진이 없어요</span>';

  let actionsHTML = '';
  if (showActions) {
    const mine = cls.teachers.find((t) => t.id === state.me.id);
    if (!mine) {
      actionsHTML = `<button class="btn-primary btn-small" style="width:auto;margin:0" onclick="requestClass(${cls.id})">이 수업 신청하기</button>`;
    } else if (mine.status === 'pending') {
      actionsHTML = `<span class="badge short">신청함 · 승인 대기중</span> <button class="btn-secondary btn-small" onclick="cancelRequest(${cls.id})">신청 취소</button>`;
    } else {
      actionsHTML = `<span class="badge ok">배정됨${mine.isResponsible ? ' (책임 T)' : ''}</span>`;
    }
  }

  return `
    <div class="class-card">
      <div class="row1">
        <div>
          <div class="time">${cls.timeStart} - ${cls.timeEnd}</div>
          <div class="place">${escapeHTML(cls.location)} ${escapeHTML(cls.room || '')}</div>
        </div>
        <span class="badge ok">첨삭진 배정 ${cls.approvedCount}명</span>
      </div>
      <div class="name-count">${escapeHTML(cls.className)} · 학생 ${cls.studentCount}명</div>
      <div class="start-info">${escapeHTML(cls.startInfo || '')}</div>
      ${cls.notes ? `<div class="notes">⚠ ${escapeHTML(cls.notes)}</div>` : ''}
      <div class="teacher-list">${teacherChips}</div>
      <div class="class-actions">${actionsHTML}</div>
    </div>
  `;
}

function groupByWeekday(classes) {
  const groups = {};
  WEEKDAYS.forEach((d) => (groups[d] = []));
  classes.forEach((c) => {
    if (!groups[c.weekday]) groups[c.weekday] = [];
    groups[c.weekday].push(c);
  });
  Object.values(groups).forEach((arr) => arr.sort((a, b) => a.timeStart.localeCompare(b.timeStart)));
  return groups;
}

function escapeHTML(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- 전체 시간표 (달력형) ----------
let allClassesCache = [];

// 달력에 크게 보이는 수업 이름을 [장소+요일+시작시각] 형태로 줄여서 만듦
// 예: 대치 카이로스, 월요일, 14:30 시작 -> "대치월2" (분은 무시하고 시만, 12시간제 숫자만)
function shortClassLabel(cls) {
  const region = (cls.location || '').split(' ')[0] || cls.location || '';
  const hour24 = parseInt((cls.timeStart || '0').split(':')[0], 10) || 0;
  let hour12 = hour24 % 12;
  if (hour12 === 0) hour12 = 12;
  return `${region}${cls.weekday}${hour12}`;
}

// 달력 칸 하나에 들어가는 요약 정보 (수업명 축약형/시간/개강일/학생수/첨삭진수/책임선생님만)
function calendarCardHTML(cls) {
  const responsible = cls.teachers.find((t) => t.isResponsible && t.status === 'approved');
  const respHTML = responsible
    ? `<span class="cal-resp-name">${escapeHTML(responsible.name)}T</span>`
    : `<span class="cal-resp-name empty">책임 미정</span>`;

  return `
    <div class="cal-card" onclick="openClassModal(${cls.id})">
      <div class="cal-name">${escapeHTML(shortClassLabel(cls))}</div>
      <div class="cal-time">${cls.timeStart}-${cls.timeEnd}</div>
      <div class="cal-start">${escapeHTML(cls.startInfo || '')}</div>
      <div class="cal-line">학생 ${cls.studentCount}명</div>
      <div class="cal-line"><span class="badge ok" style="padding:1px 7px;font-size:11px;">첨삭진 ${cls.approvedCount}명</span></div>
      <div class="cal-line">${respHTML}</div>
    </div>
  `;
}

function buildCalendarGrid(classes) {
  const groups = groupByWeekday(classes);
  let html = '<div class="calendar-wrapper"><div class="calendar-grid">';
  WEEKDAYS.forEach((d) => {
    html += `<div class="cal-col"><div class="cal-col-header">${d}요일</div>`;
    if (groups[d].length) {
      groups[d].forEach((c) => (html += calendarCardHTML(c)));
    } else {
      html += `<div class="cal-empty">수업 없음</div>`;
    }
    html += `</div>`;
  });
  html += '</div></div>';
  return html;
}

async function renderAllClasses() {
  const panel = document.getElementById('panel-all');
  panel.innerHTML = '<p class="empty-msg">불러오는 중...</p>';
  try {
    allClassesCache = await api('/api/classes');
    panel.innerHTML = allClassesCache.length
      ? buildCalendarGrid(allClassesCache)
      : '<p class="empty-msg">등록된 수업이 없어요.</p>';
  } catch (e) {
    panel.innerHTML = `<p class="empty-msg">${escapeHTML(e.message)}</p>`;
  }
}

// ---------- 수업 클릭 시 뜨는 상세/신청 모달 ----------
function openClassModal(id) {
  const cls = allClassesCache.find((c) => c.id === id);
  if (!cls) return;
  document.getElementById('classModalBox').innerHTML = classDetailHTML(cls);
  document.getElementById('classModalOverlay').classList.remove('hidden');
}

function closeClassModal() {
  document.getElementById('classModalOverlay').classList.add('hidden');
}

function classDetailHTML(cls) {
  return `
    <div class="modal-topbar">
      <div class="modal-place">${escapeHTML(cls.location)} ${escapeHTML(cls.room || '')}</div>
      <button class="btn-secondary btn-small" onclick="closeClassModal()">닫기</button>
    </div>
    ${classCardHTML(cls, { showActions: true })}
  `;
}

async function requestClass(id) {
  try {
    await api(`/api/classes/${id}/request`, 'POST');
    showToast('신청했어요! 관리자 승인을 기다려주세요.');
    await renderAllClasses();
    if (!document.getElementById('classModalOverlay').classList.contains('hidden')) openClassModal(id);
  } catch (e) {
    showToast(e.message);
  }
}

async function cancelRequest(id) {
  try {
    await api(`/api/classes/${id}/request`, 'DELETE');
    showToast('신청을 취소했어요.');
    await renderAllClasses();
    if (!document.getElementById('classModalOverlay').classList.contains('hidden')) openClassModal(id);
  } catch (e) {
    showToast(e.message);
  }
}

// ---------- 내 시간표 ----------
async function renderMyClasses() {
  const panel = document.getElementById('panel-mine');
  panel.innerHTML = '<p class="empty-msg">불러오는 중...</p>';
  try {
    const classes = await api('/api/me/classes');
    if (!classes.length) {
      panel.innerHTML = '<p class="empty-msg">아직 배정된 수업이 없어요. "전체 시간표" 탭에서 원하는 수업을 신청해보세요.</p>';
      return;
    }
    const groups = groupByWeekday(classes);
    let html = '';
    WEEKDAYS.forEach((d) => {
      if (!groups[d].length) return;
      html += `<div class="day-group"><div class="day-title">${d}요일</div>`;
      groups[d].forEach((c) => (html += classCardHTML(c, { showActions: false })));
      html += `</div>`;
    });
    panel.innerHTML = html;
  } catch (e) {
    panel.innerHTML = `<p class="empty-msg">${escapeHTML(e.message)}</p>`;
  }
}

// ---------- 첨삭 기록 (서면/대면, 정산) ----------
let recordsMonth = new Date().toISOString().slice(0, 7); // 'YYYY-MM'
let recordsMyClassesCache = [];

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

async function renderRecords() {
  const panel = document.getElementById('panel-records');
  panel.innerHTML = '<p class="empty-msg">불러오는 중...</p>';
  try {
    const [myClasses, data] = await Promise.all([
      api('/api/me/classes'),
      api(`/api/me/records?month=${recordsMonth}`),
    ]);
    recordsMyClassesCache = myClasses;

    const s = data.summary;
    const summaryHTML = `
      <div class="form-card">
        <h3>이번 달 정산 요약</h3>
        <div style="margin-bottom:10px;">
          <label style="display:inline-block;margin:0 8px 0 0;">조회 월</label>
          <input type="month" id="recordsMonthInput" value="${recordsMonth}" style="width:auto;display:inline-block;padding:8px;" onchange="changeRecordsMonth(this.value)" />
        </div>
        <div style="font-size:14px;line-height:1.9;">
          서면첨삭 ${s.writtenCount}건 × ${s.writtenRate.toLocaleString()}원 = <b>${(s.writtenCount * s.writtenRate).toLocaleString()}원</b><br/>
          대면첨삭(기실방) ${s.inPersonCount4000}건 × 4,000원 = <b>${(s.inPersonCount4000 * 4000).toLocaleString()}원</b><br/>
          대면첨삭(실전반 등) ${s.inPersonCount5000}건 × 5,000원 = <b>${(s.inPersonCount5000 * 5000).toLocaleString()}원</b><br/>
          <span style="font-size:16px;">합계: <b style="color:var(--primary);">${s.totalPay.toLocaleString()}원</b></span>
        </div>
      </div>
    `;

    const classOptions = myClasses
      .map((c) => `<option value="${c.id}">${c.weekday} ${c.timeStart} · ${escapeHTML(c.location)} · ${escapeHTML(c.className)}</option>`)
      .join('');

    const formHTML = `
      <div class="form-card">
        <h3>첨삭 기록 추가</h3>
        <p style="color:var(--muted);font-size:13px;margin:0 0 10px;">
          배정받은 학생 이름을 한 번에 입력하면(보통 7~10명) 전부 서면첨삭 1건씩 자동 기록돼요.
          나중에 한두 명만 추가하거나 빠뜨린 학생을 챙길 때도 같은 칸에 이름만 적어서 추가하면 돼요.
          대면으로도 첨삭한 학생은 아래 기록 목록에서 "대면첨삭" 체크박스를 눌러주세요.
        </p>
        <label>날짜</label>
        <input type="date" id="rec_date" value="${todayStr()}" />
        <label>수업</label>
        <select id="rec_class">${classOptions || '<option value="">배정된 수업이 없어요</option>'}</select>
        <label>학생 이름 (한 줄에 한 명씩, 또는 쉼표로 구분)</label>
        <textarea id="rec_students" rows="4" placeholder="예:&#10;김민수&#10;박지은&#10;최현우"></textarea>
        <button class="btn-primary" onclick="addRecordsBulk()">일괄 등록</button>
      </div>
    `;

    let historyHTML = '<div class="form-card"><h3>기록 목록</h3>';
    if (!data.records.length) {
      historyHTML += '<p class="empty-msg">이번 달 기록이 없어요.</p>';
    } else {
      // 날짜 -> 수업 순서로 묶어서, 같은 날 여러 수업을 했어도 수업별로 학생이 구분되어 보이게 함
      const byDate = {};
      data.records.forEach((r) => {
        if (!byDate[r.date]) byDate[r.date] = {};
        const key = r.classId;
        if (!byDate[r.date][key]) byDate[r.date][key] = { cls: r.class, items: [] };
        byDate[r.date][key].items.push(r);
      });
      Object.keys(byDate)
        .sort((a, b) => (a < b ? 1 : -1))
        .forEach((date) => {
          historyHTML += `<div class="day-title" style="margin-top:12px;">${date}</div>`;
          Object.values(byDate[date]).forEach((group) => {
            const cls = group.cls;
            const clsLabel = cls
              ? `${cls.weekday}요일 ${cls.timeStart} · ${escapeHTML(cls.location)} · ${escapeHTML(cls.className)}`
              : '(삭제된 수업)';
            historyHTML += `<div style="font-weight:700;font-size:13px;color:var(--primary);margin:10px 0 4px;">${clsLabel}</div>`;
            group.items.forEach((r) => {
              historyHTML += `
                <div class="req-card" style="margin-bottom:8px;">
                  <div class="who">${escapeHTML(r.studentName)}</div>
                  <div class="req-actions" style="align-items:center;">
                    <label style="display:inline-flex;align-items:center;gap:4px;font-size:13px;color:var(--text);margin:0;">
                      <input type="checkbox" style="width:auto;" ${r.inPerson ? 'checked' : ''} onchange="toggleInPerson(${r.id}, this.checked)" /> 대면첨삭
                    </label>
                    <button class="btn-danger btn-small" onclick="deleteRecord(${r.id})">삭제</button>
                  </div>
                </div>
              `;
            });
          });
        });
    }
    historyHTML += '</div>';

    panel.innerHTML = summaryHTML + formHTML + historyHTML;
  } catch (e) {
    panel.innerHTML = `<p class="empty-msg">${escapeHTML(e.message)}</p>`;
  }
}

function changeRecordsMonth(value) {
  if (!value) return;
  recordsMonth = value;
  renderRecords();
}

async function addRecordsBulk() {
  const date = document.getElementById('rec_date').value;
  const classId = document.getElementById('rec_class').value;
  const textarea = document.getElementById('rec_students');
  // 줄바꿈이든 쉼표든 상관없이 이름 목록으로 나눠줌
  const studentNames = textarea.value
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (!date || !classId) {
    showToast('날짜와 수업을 선택해주세요.');
    return;
  }
  if (!studentNames.length) {
    showToast('학생 이름을 한 명 이상 입력해주세요.');
    return;
  }
  try {
    const result = await api('/api/records/bulk', 'POST', { classId: Number(classId), date, studentNames });
    textarea.value = '';
    let msg = `${result.created.length}명 기록했어요.`;
    if (result.skipped.length) msg += ` (이미 등록된 ${result.skipped.length}명은 건너뜀: ${result.skipped.join(', ')})`;
    showToast(msg);
    recordsMonth = date.slice(0, 7);
    renderRecords();
  } catch (e) {
    showToast(e.message);
  }
}

async function toggleInPerson(id, checked) {
  try {
    await api(`/api/records/${id}`, 'PUT', { inPerson: checked });
    renderRecords();
  } catch (e) {
    showToast(e.message);
  }
}

async function deleteRecord(id) {
  if (!confirm('이 기록을 삭제할까요?')) return;
  try {
    await api(`/api/records/${id}`, 'DELETE');
    showToast('삭제했어요.');
    renderRecords();
  } catch (e) {
    showToast(e.message);
  }
}

// ---------- 관리자: 승인 대기 ----------
async function renderRequests() {
  const panel = document.getElementById('panel-requests');
  panel.innerHTML = '<p class="empty-msg">불러오는 중...</p>';
  try {
    const reqs = await api('/api/admin/requests');
    if (!reqs.length) {
      panel.innerHTML = '<p class="empty-msg">승인 대기 중인 신청이 없어요.</p>';
      return;
    }
    panel.innerHTML = reqs
      .map(
        (r) => `
      <div class="req-card">
        <div class="who">${escapeHTML(r.teacher.name)}</div>
        <div class="what">${escapeHTML(r.class.weekday)}요일 ${r.class.timeStart}-${r.class.timeEnd} · ${escapeHTML(r.class.location)} · ${escapeHTML(r.class.className)}</div>
        <div class="req-actions">
          <button class="btn-primary btn-small" style="width:auto;margin:0" onclick="approveReq(${r.id})">승인</button>
          <button class="btn-danger btn-small" onclick="rejectReq(${r.id})">거절</button>
        </div>
      </div>`
      )
      .join('');
  } catch (e) {
    panel.innerHTML = `<p class="empty-msg">${escapeHTML(e.message)}</p>`;
  }
}

async function approveReq(id) {
  try {
    await api(`/api/admin/requests/${id}/approve`, 'POST');
    showToast('승인했어요.');
    renderRequests();
  } catch (e) {
    showToast(e.message);
  }
}
async function rejectReq(id) {
  try {
    await api(`/api/admin/requests/${id}/reject`, 'POST');
    showToast('거절했어요.');
    renderRequests();
  } catch (e) {
    showToast(e.message);
  }
}

// ---------- 관리자: 수업 관리 ----------
let allTeachersCache = [];

async function renderManage() {
  const panel = document.getElementById('panel-manage');
  panel.innerHTML = '<p class="empty-msg">불러오는 중...</p>';
  try {
    const [classes, teachers] = await Promise.all([api('/api/classes'), api('/api/admin/teachers')]);
    allTeachersCache = teachers;

    const studentSearchHTML = `
      <div class="form-card">
        <h3>학생 검색 (담당 선생님 찾기)</h3>
        <p style="color:var(--muted);font-size:13px;margin:0 0 10px;">
          "OOO 학생 첨삭한 선생님 연락주세요" 같은 문의가 오면, 학생 이름으로 검색해서 어느 선생님이 언제 첨삭했는지 바로 찾을 수 있어요.
        </p>
        <div style="display:flex;gap:8px;">
          <input type="text" id="studentSearchInput" placeholder="학생 이름 입력" style="flex:1;" onkeydown="if(event.key==='Enter') searchStudent()" />
          <button class="btn-secondary" style="white-space:nowrap;" onclick="searchStudent()">검색</button>
        </div>
        <div id="studentSearchResult"></div>
      </div>
    `;

    const scheduleUpdateHTML = `
      <div class="form-card">
        <h3>최신 시간표로 업데이트</h3>
        <p style="color:var(--muted);font-size:13px;margin:0 0 10px;">
          새 두 달치 시간표 파일이 나오면, 이 버튼을 눌러서 수업 목록(장소/시간/학생수)과 첨삭진 배정을 한 번에 최신 내용으로 바꿀 수 있어요.
          <b>선생님들의 로그인 계정과 비밀번호는 그대로 유지돼요.</b>
        </p>
        <button class="btn-primary" onclick="reloadSchedule()">최신 시간표로 업데이트</button>
      </div>
      <div id="importResultBox"></div>
    `;

    const teacherManageHTML = `
      <div class="form-card">
        <h3>첨삭진 관리 (${teachers.length}명)</h3>
        <p style="color:var(--muted);font-size:13px;margin:0 0 10px;">
          여기서 이름을 먼저 등록해야, 그 이름으로 처음 로그인할 때 본인이 비밀번호를 정해서 가입할 수 있어요.
          등록되지 않은 이름으로는 가입이 안 돼요.
        </p>
        <div class="teacher-list">
          ${teachers
            .map(
              (t) => `
                <span class="teacher-chip ${!t.claimed ? 'pending' : ''}">
                  ${escapeHTML(t.name)}
                  ${t.role === 'admin' ? ' · 관리자' : ''}
                  ${t.claimed ? ' · 가입완료' : ' · 가입 전'}
                  <a href="#" onclick="toggleAdmin(event, ${t.id}, '${t.role === 'admin' ? 'teacher' : 'admin'}')" style="margin-left:6px;color:var(--primary);">${t.role === 'admin' ? '관리자 해제' : '관리자 지정'}</a>
                  <a href="#" onclick="deleteTeacher(event, ${t.id}, '${escapeHTML(t.name)}')" style="margin-left:6px;color:var(--danger);">삭제</a>
                </span>`
            )
            .join('')}
        </div>
        <label>새 선생님 이름 추가</label>
        <div style="display:flex;gap:8px;">
          <input type="text" id="newTeacherName" placeholder="예: 홍길동" style="flex:1;" />
          <button class="btn-secondary" style="white-space:nowrap;" onclick="addTeacher()">추가</button>
        </div>
      </div>
    `;

    const formHTML = `
      <div class="form-card">
        <h3>새 수업 추가</h3>
        <div class="grid2">
          <div>
            <label>요일</label>
            <select id="f_weekday">${WEEKDAYS.map((d) => `<option value="${d}">${d}</option>`).join('')}</select>
          </div>
          <div>
            <label>학생 수</label>
            <input type="number" id="f_count" placeholder="예: 30" />
          </div>
          <div>
            <label>시작 시간</label>
            <input type="text" id="f_start" placeholder="예: 14:30" />
          </div>
          <div>
            <label>종료 시간</label>
            <input type="text" id="f_end" placeholder="예: 16:30" />
          </div>
          <div>
            <label>장소</label>
            <input type="text" id="f_location" placeholder="예: 대치 카이로스" />
          </div>
          <div>
            <label>강의실</label>
            <input type="text" id="f_room" placeholder="예: 201호" />
          </div>
          <div>
            <label>수업명</label>
            <input type="text" id="f_classname" placeholder="예: 기실방" />
          </div>
          <div>
            <label>개강 정보</label>
            <input type="text" id="f_startinfo" placeholder="예: 7/20 개강 (4주)" />
          </div>
        </div>
        <label>참고사항 (선택)</label>
        <input type="text" id="f_notes" placeholder="예: 8/2 - 최지영X" />
        <button class="btn-primary" onclick="createClass()">수업 추가하기</button>
      </div>
    `;

    const groups = groupByWeekday(classes);
    let listHTML = '';
    WEEKDAYS.forEach((d) => {
      if (!groups[d].length) return;
      listHTML += `<div class="day-group"><div class="day-title">${d}요일</div>`;
      groups[d].forEach((c) => (listHTML += manageRowHTML(c)));
      listHTML += `</div>`;
    });

    const dangerZoneHTML = `
      <div class="form-card">
        <h3>전체 초기화</h3>
        <p style="color:var(--muted);font-size:13px;margin:0 0 10px;">
          모든 선생님 계정, 로그인, 수업, 배정을 전부 지우고 코드에 저장된 처음 상태로 되돌려요.
          평소에는 쓸 일이 거의 없고, 계정 방식이 크게 바뀌었을 때 한 번 정리하는 용도예요.
        </p>
        <button class="btn-danger" onclick="factoryReset()">전체 초기화</button>
      </div>
    `;

    panel.innerHTML = studentSearchHTML + scheduleUpdateHTML + teacherManageHTML + formHTML + listHTML + dangerZoneHTML;
  } catch (e) {
    panel.innerHTML = `<p class="empty-msg">${escapeHTML(e.message)}</p>`;
  }
}

function manageRowHTML(cls) {
  const teacherOptions = allTeachersCache
    .filter((t) => !cls.teachers.some((ct) => ct.id === t.id))
    .map((t) => `<option value="${t.id}">${escapeHTML(t.name)}</option>`)
    .join('');

  const assignedList = cls.teachers
    .map(
      (t) => `
      <span class="teacher-chip ${t.isResponsible ? 'responsible' : ''} ${t.status === 'pending' ? 'pending' : ''}">
        ${escapeHTML(t.name)}${t.isResponsible ? 'T' : ''}${t.status === 'pending' ? ' (대기)' : ''}
        <a href="#" onclick="removeAssign(event, ${cls.id}, ${t.id})" style="color:#e03131;margin-left:4px;">✕</a>
      </span>`
    )
    .join('');

  return `
    <div class="admin-class-row">
      <div class="time">${cls.weekday}요일 ${cls.timeStart}-${cls.timeEnd}</div>
      <div class="place">${escapeHTML(cls.location)} ${escapeHTML(cls.room || '')} · ${escapeHTML(cls.className)} · 학생 ${cls.studentCount}명 · 첨삭진 ${cls.approvedCount}명 배정됨</div>
      <div class="quick-edit">
        <label style="margin:0;">학생 수 수정</label>
        <input type="number" id="count_${cls.id}" value="${cls.studentCount}" />
        <button class="btn-secondary btn-small" onclick="updateStudentCount(${cls.id})">저장</button>
      </div>
      <div class="teacher-list">${assignedList || '<span style="color:#adb5bd;font-size:12px;">배정 없음</span>'}</div>
      <div class="actions">
        <select id="assign_sel_${cls.id}" style="max-width:140px;">
          <option value="">선생님 선택</option>
          ${teacherOptions}
        </select>
        <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;color:var(--muted);margin:0;">
          <input type="checkbox" id="assign_resp_${cls.id}" style="width:auto;" /> 책임(T)
        </label>
        <button class="btn-secondary btn-small" onclick="assignTeacher(${cls.id})">배정 추가</button>
        <button class="btn-danger btn-small" onclick="deleteClass(${cls.id})">수업 삭제</button>
        <button class="btn-secondary btn-small" onclick="editClass(${cls.id})">전체 수정</button>
      </div>
    </div>
  `;
}

async function searchStudent() {
  const input = document.getElementById('studentSearchInput');
  const q = input.value.trim();
  const box = document.getElementById('studentSearchResult');
  if (!q) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = '<p class="empty-msg">검색 중...</p>';
  try {
    const results = await api(`/api/admin/records/search?studentName=${encodeURIComponent(q)}`);
    if (!results.length) {
      box.innerHTML = '<p class="empty-msg">해당 이름으로 기록된 첨삭이 없어요.</p>';
      return;
    }
    box.innerHTML = results
      .map((r) => {
        const clsLabel = r.class
          ? `${r.class.weekday} ${r.class.timeStart} · ${escapeHTML(r.class.location)} · ${escapeHTML(r.class.className)}`
          : '(삭제된 수업)';
        return `
          <div class="req-card" style="margin-top:8px;">
            <div class="who">${escapeHTML(r.studentName)} — ${escapeHTML(r.teacherName)} 선생님</div>
            <div class="what">${r.date} · ${clsLabel} ${r.inPerson ? '· 대면첨삭 포함' : ''}</div>
          </div>
        `;
      })
      .join('');
  } catch (e) {
    box.innerHTML = `<p class="empty-msg">${escapeHTML(e.message)}</p>`;
  }
}

async function updateStudentCount(classId) {
  const input = document.getElementById(`count_${classId}`);
  const newCount = Number(input.value);
  if (!newCount || newCount < 1) {
    showToast('올바른 학생 수를 입력해주세요.');
    return;
  }
  const classes = await api('/api/classes');
  const cls = classes.find((c) => c.id === classId);
  if (!cls) return;
  try {
    await api(`/api/admin/classes/${classId}`, 'PUT', {
      weekday: cls.weekday,
      timeStart: cls.timeStart,
      timeEnd: cls.timeEnd,
      location: cls.location,
      room: cls.room,
      className: cls.className,
      studentCount: newCount,
      startInfo: cls.startInfo,
      notes: cls.notes,
    });
    showToast('학생 수를 수정했어요.');
    renderManage();
  } catch (e) {
    showToast(e.message);
  }
}

async function createClass() {
  const body = {
    weekday: document.getElementById('f_weekday').value,
    timeStart: document.getElementById('f_start').value.trim(),
    timeEnd: document.getElementById('f_end').value.trim(),
    location: document.getElementById('f_location').value.trim(),
    room: document.getElementById('f_room').value.trim(),
    className: document.getElementById('f_classname').value.trim(),
    studentCount: document.getElementById('f_count').value,
    startInfo: document.getElementById('f_startinfo').value.trim(),
    notes: document.getElementById('f_notes').value.trim(),
  };
  try {
    await api('/api/admin/classes', 'POST', body);
    showToast('수업을 추가했어요.');
    renderManage();
  } catch (e) {
    showToast(e.message);
  }
}

async function editClass(id) {
  const classes = await api('/api/classes');
  const cls = classes.find((c) => c.id === id);
  if (!cls) return;
  const weekday = prompt('요일 (월/화/수/목/금/토/일)', cls.weekday) || cls.weekday;
  const timeStart = prompt('시작 시간', cls.timeStart) || cls.timeStart;
  const timeEnd = prompt('종료 시간', cls.timeEnd) || cls.timeEnd;
  const location = prompt('장소', cls.location) || cls.location;
  const room = prompt('강의실', cls.room || '') ?? cls.room;
  const className = prompt('수업명', cls.className) || cls.className;
  const studentCount = prompt('학생 수', cls.studentCount) || cls.studentCount;
  const startInfo = prompt('개강 정보', cls.startInfo || '') ?? cls.startInfo;
  const notes = prompt('참고사항', cls.notes || '') ?? cls.notes;
  try {
    await api(`/api/admin/classes/${id}`, 'PUT', {
      weekday, timeStart, timeEnd, location, room, className, studentCount, startInfo, notes,
    });
    showToast('수정했어요.');
    renderManage();
  } catch (e) {
    showToast(e.message);
  }
}

async function deleteClass(id) {
  if (!confirm('이 수업을 정말 삭제할까요?')) return;
  try {
    await api(`/api/admin/classes/${id}`, 'DELETE');
    showToast('삭제했어요.');
    renderManage();
  } catch (e) {
    showToast(e.message);
  }
}

async function assignTeacher(classId) {
  const sel = document.getElementById(`assign_sel_${classId}`);
  const teacherId = Number(sel.value);
  const isResponsible = document.getElementById(`assign_resp_${classId}`).checked;
  if (!teacherId) {
    showToast('선생님을 선택해주세요.');
    return;
  }
  try {
    await api(`/api/admin/classes/${classId}/assign`, 'POST', { teacherId, isResponsible });
    showToast('배정했어요.');
    renderManage();
  } catch (e) {
    showToast(e.message);
  }
}

async function removeAssign(ev, classId, teacherId) {
  ev.preventDefault();
  try {
    await api(`/api/admin/classes/${classId}/teachers/${teacherId}`, 'DELETE');
    showToast('배정을 해제했어요.');
    renderManage();
  } catch (e) {
    showToast(e.message);
  }
}

// ---------- 관리자: 첨삭진(선생님) 추가/삭제/권한 ----------
async function addTeacher() {
  const input = document.getElementById('newTeacherName');
  const name = input.value.trim();
  if (!name) {
    showToast('이름을 입력해주세요.');
    return;
  }
  try {
    await api('/api/admin/teachers', 'POST', { name });
    showToast(`${name}님을 등록했어요. 이제 이 이름으로 가입할 수 있어요.`);
    input.value = '';
    renderManage();
  } catch (e) {
    showToast(e.message);
  }
}

async function deleteTeacher(ev, id, name) {
  ev.preventDefault();
  if (!confirm(`${name} 선생님을 정말 삭제할까요? 배정된 수업도 함께 정리돼요.`)) return;
  try {
    await api(`/api/admin/teachers/${id}`, 'DELETE');
    showToast('삭제했어요.');
    renderManage();
  } catch (e) {
    showToast(e.message);
  }
}

async function toggleAdmin(ev, id, newRole) {
  ev.preventDefault();
  const msg = newRole === 'admin' ? '관리자 권한을 부여할까요?' : '관리자 권한을 해제할까요?';
  if (!confirm(msg)) return;
  try {
    await api(`/api/admin/teachers/${id}/role`, 'POST', { role: newRole });
    showToast('변경했어요.');
    renderManage();
  } catch (e) {
    showToast(e.message);
  }
}

async function reloadSchedule() {
  const ok = confirm('현재 등록된 모든 수업이 코드에 저장된 최신 시간표로 교체돼요. (선생님 로그인 계정은 유지됩니다) 계속할까요?');
  if (!ok) return;
  const box = document.getElementById('importResultBox');
  box.innerHTML = '<p class="empty-msg">업데이트 중...</p>';
  try {
    const data = await api('/api/admin/reload-schedule', 'POST');
    const resultHTML = data.newTeacherNames.length
      ? `<div class="form-card"><h3>새로 등록된 선생님</h3><p style="color:var(--muted);font-size:13px;">${data.newTeacherNames.map(escapeHTML).join(', ')} — 아직 가입 전이에요. 본인 이름+원하는 비밀번호로 처음 로그인하면 가입돼요.</p></div>`
      : '<p class="empty-msg">새로 추가된 선생님은 없어요.</p>';

    showToast('최신 시간표로 업데이트했어요.');
    await renderManage();
    const freshBox = document.getElementById('importResultBox');
    if (freshBox) freshBox.innerHTML = resultHTML;
  } catch (e) {
    box.innerHTML = `<p class="empty-msg">${escapeHTML(e.message)}</p>`;
  }
}

async function factoryReset() {
  const ok = confirm('정말로 전체 초기화할까요? 모든 선생님 계정과 배정이 사라지고 처음 상태로 돌아가요. 되돌릴 수 없어요.');
  if (!ok) return;
  try {
    await api('/api/admin/factory-reset', 'POST');
    showToast('초기화했어요. 다시 로그인해주세요.');
    localStorage.removeItem('token');
    state = { token: null, me: null, activeTab: 'all' };
    mainView.classList.add('hidden');
    loginView.classList.remove('hidden');
  } catch (e) {
    showToast(e.message);
  }
}

// ---------- 내 정보 (비밀번호 변경) ----------
function renderSettings() {
  const panel = document.getElementById('panel-settings');
  panel.innerHTML = `
    <div class="form-card">
      <h3>내 정보</h3>
      <p style="color:var(--muted);font-size:14px;">이름: ${escapeHTML(state.me.name)}</p>
      <label>새 비밀번호 (숫자 4자리)</label>
      <input type="tel" inputmode="numeric" maxlength="4" class="pin" id="newPin" placeholder="••••" />
      <button class="btn-primary" onclick="changePin()">비밀번호 변경</button>
      <div class="error-msg" id="pinError"></div>
    </div>
  `;
}

async function changePin() {
  const newPin = document.getElementById('newPin').value.trim();
  const errBox = document.getElementById('pinError');
  try {
    await api('/api/me/pin', 'POST', { newPin });
    errBox.textContent = '';
    showToast('비밀번호를 변경했어요.');
    document.getElementById('newPin').value = '';
  } catch (e) {
    errBox.textContent = e.message;
  }
}

// ---------- 시작 ----------
if (state.token) {
  enterApp();
}
