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
    const result = name
      ? await api('/api/signup', 'POST', { name, pin })
      : await api('/api/login', 'POST', { pin });
    state.token = result.token;
    state.me = result.teacher;
    localStorage.setItem('token', state.token);
    enterApp();
  } catch (e) {
    errBox.textContent = e.message;
  }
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
  ['all', 'mine', 'requests', 'manage', 'settings'].forEach((t) => {
    document.getElementById('panel-' + t).classList.toggle('hidden', t !== tab);
  });
  if (tab === 'all') renderAllClasses();
  if (tab === 'mine') renderMyClasses();
  if (tab === 'requests') renderRequests();
  if (tab === 'manage') renderManage();
  if (tab === 'settings') renderSettings();
}

// ---------- 공통: 수업 카드 하나 그리기 ----------
function classCardHTML(cls, { showActions }) {
  const badgeClass = cls.isShort ? 'short' : 'ok';
  const badgeText = cls.isShort
    ? `첨삭진 부족 (최소 ${cls.minNeeded}명 필요 / 현재 ${cls.approvedCount}명)`
    : `충원됨 (최소 ${cls.minNeeded}명 / 현재 ${cls.approvedCount}명)`;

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
        <span class="badge ${badgeClass}">${badgeText}</span>
      </div>
      <div class="name-count">${escapeHTML(cls.className)} · 학생 ${cls.studentCount}명</div>
      <div class="start-info">${escapeHTML(cls.startInfo || '')}</div>
      ${cls.notes ? `<div class="notes">⚠ ${escapeHTML(cls.notes)}</div>` : ''}
      <div class="teacher-list">${teacherChips}</div>
      ${cls.existingNote ? `<div class="existing-note">기존 배정 참고: ${escapeHTML(cls.existingNote)}</div>` : ''}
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

// 달력 칸 하나에 들어가는 요약 정보 (수업명/시간/개강일/학생수/첨삭진수/책임선생님만)
function calendarCardHTML(cls) {
  const responsible = cls.teachers.find((t) => t.isResponsible && t.status === 'approved');
  const respHTML = responsible
    ? `<span class="cal-resp-name">${escapeHTML(responsible.name)}T</span>`
    : `<span class="cal-resp-name empty">책임 미정</span>`;
  const badgeClass = cls.isShort ? 'short' : 'ok';

  return `
    <div class="cal-card" onclick="openClassModal(${cls.id})">
      <div class="cal-name">${escapeHTML(cls.className)}</div>
      <div class="cal-time">${cls.timeStart}-${cls.timeEnd}</div>
      <div class="cal-start">${escapeHTML(cls.startInfo || '')}</div>
      <div class="cal-line">학생 ${cls.studentCount}명</div>
      <div class="cal-line"><span class="badge ${badgeClass}" style="padding:1px 7px;font-size:11px;">첨삭 ${cls.approvedCount}/${cls.minNeeded}명</span></div>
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

    const importHTML = `
      <div class="form-card">
        <h3>기존(사진) 시간표 배정 반영</h3>
        <p style="color:var(--muted);font-size:13px;margin:0 0 10px;">
          각 수업 카드 아래 "기존 배정 참고" 텍스트를 실제 선생님 계정과 배정으로 한 번에 바꿔줘요.
          이미 있는 이름은 기존 계정을 그대로 쓰고, 처음 나오는 이름은 임시 비밀번호로 새 계정을 만들어요.
          결과로 나온 임시 비밀번호를 해당 선생님께 카톡으로 전달해주시면, 그걸로 로그인 후 원하는 번호로 바꾸시면 돼요.
        </p>
        <button class="btn-primary" onclick="importExistingAll()">기존 배정 전체 반영하기</button>
      </div>
      <div id="importResultBox"></div>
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

    const teacherListHTML = `
      <div class="form-card">
        <h3>선생님 목록 (${teachers.length}명)</h3>
        <div class="teacher-list">
          ${teachers
            .map(
              (t) =>
                `<span class="teacher-chip ${t.pinIsTemporary ? 'pending' : ''}">
                  ${escapeHTML(t.name)}
                  ${t.role === 'admin' ? ' · 관리자' : ''}
                  ${t.pinIsTemporary ? ` · 임시 비번 ${t.pin} (아직 로그인 전)` : ' · 가입완료'}
                </span>`
            )
            .join('')}
        </div>
      </div>
    `;

    panel.innerHTML = importHTML + teacherListHTML + formHTML + listHTML;
  } catch (e) {
    panel.innerHTML = `<p class="empty-msg">${escapeHTML(e.message)}</p>`;
  }
}

async function importExistingAll() {
  const box = document.getElementById('importResultBox');
  box.innerHTML = '<p class="empty-msg">반영 중...</p>';
  try {
    const results = await api('/api/admin/import-existing-all', 'POST');
    const newAccounts = [];
    results.forEach((r) => {
      r.teachers.forEach((t) => {
        if (t.isNewAccount || t.pin) newAccounts.push(t);
      });
    });

    let resultHTML;
    if (!newAccounts.length) {
      resultHTML = '<p class="empty-msg">반영할 새 계정이 없어요. 이미 다 반영되어 있어요.</p>';
    } else {
      // 이름 기준 중복 제거해서 보여주기
      const uniqueMap = {};
      newAccounts.forEach((t) => (uniqueMap[t.name] = t));
      const rows = Object.values(uniqueMap)
        .map((t) => `<div style="padding:6px 0;border-bottom:1px solid var(--border);">${escapeHTML(t.name)} — 임시 비밀번호 <b>${t.pin}</b></div>`)
        .join('');
      resultHTML = `
        <div class="form-card">
          <h3>새로 만들어진(또는 아직 미로그인) 계정 목록</h3>
          <p style="color:var(--muted);font-size:13px;">이 임시 비밀번호를 각 선생님께 카톡으로 전달해주세요. 로그인 후 "내 정보"에서 원하는 번호로 바꾸실 수 있어요.</p>
          ${rows}
        </div>
      `;
    }

    showToast('기존 배정을 반영했어요.');
    // renderManage()가 화면 전체를 다시 그리므로, 그 후에 결과 박스를 다시 채워줌
    await renderManage();
    const freshBox = document.getElementById('importResultBox');
    if (freshBox) freshBox.innerHTML = resultHTML;
  } catch (e) {
    box.innerHTML = `<p class="empty-msg">${escapeHTML(e.message)}</p>`;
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
      <div class="place">${escapeHTML(cls.location)} ${escapeHTML(cls.room || '')} · ${escapeHTML(cls.className)} · 학생 ${cls.studentCount}명 (최소 ${cls.minNeeded}명 필요)</div>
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
        <button class="btn-secondary btn-small" onclick="editClass(${cls.id})">수정</button>
      </div>
    </div>
  `;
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
