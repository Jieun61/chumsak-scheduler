// 첨삭진 시간표/배정 관리 서버
// 초보자를 위한 설명: 이 파일은 "웹 서버"입니다.
// 웹 서버란, 여러 사람이 인터넷 주소로 접속했을 때 필요한 정보(시간표, 로그인 등)를
// 돌려주고, 반대로 사람들이 보낸 정보(신청, 승인 등)를 저장해주는 프로그램이에요.

const express = require('express');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- 로그인 관련 도구 함수 ----------

function getTeacherFromToken(token) {
  if (!token) return null;
  const session = db.data.sessions.find((s) => s.token === token);
  if (!session) return null;
  return db.data.teachers.find((t) => t.id === session.teacherId) || null;
}

// 로그인이 필요한 요청인지 확인하는 "문지기" 함수
function auth(req, res, next) {
  const header = req.headers['authorization'] || '';
  const token = header.replace('Bearer ', '');
  const teacher = getTeacherFromToken(token);
  if (!teacher) return res.status(401).json({ error: '로그인이 필요해요.' });
  req.teacher = teacher;
  next();
}

// 관리자만 할 수 있는 요청인지 확인하는 "문지기" 함수
function adminOnly(req, res, next) {
  if (req.teacher.role !== 'admin') {
    return res.status(403).json({ error: '관리자만 할 수 있는 작업이에요.' });
  }
  next();
}

function makeToken() {
  return crypto.randomBytes(24).toString('hex');
}

function isValidPin(pin) {
  return typeof pin === 'string' && /^\d{4}$/.test(pin);
}

function pub(teacher) {
  return { id: teacher.id, name: teacher.name, role: teacher.role };
}

// ---------- 회원가입(=가입 승인된 이름을 본인 비밀번호로 등록) / 로그인 ----------
//
// 이제는 "아무나" 가입할 수 없어요. 총괄관리자가 "첨삭진 관리"에서 먼저 이름을 등록해둬야
// 그 이름으로 처음 로그인할 때 비밀번호(4자리)를 정해서 가입(=계정 활성화)할 수 있어요.
// 관리자가 등록한 이름은 pin 값이 null인 상태로 존재합니다 (아직 본인이 비밀번호를 정하지 않음).

// 처음 로그인하는 선생님: 이름 + 원하는 4자리 비밀번호로 계정을 "가입 완료" 상태로 만듦
app.post('/api/signup', (req, res) => {
  const { name, pin } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: '이름을 입력해주세요.' });
  if (!isValidPin(pin)) return res.status(400).json({ error: '비밀번호는 숫자 4자리여야 해요.' });

  const trimmedName = name.trim();
  const teacher = db.data.teachers.find((t) => t.name === trimmedName);

  if (!teacher) {
    return res
      .status(404)
      .json({ error: '총괄관리자가 등록하지 않은 이름이에요. 총괄관리자에게 이름 등록을 요청해주세요.' });
  }
  if (teacher.pin !== null) {
    return res.status(400).json({ error: '이미 가입된 이름이에요. 이름과 비밀번호로 로그인해주세요.' });
  }
  if (db.data.teachers.some((t) => t.pin === pin)) {
    return res.status(400).json({ error: '이미 사용 중인 비밀번호예요. 다른 4자리 숫자를 골라주세요.' });
  }

  teacher.pin = pin;
  const token = makeToken();
  db.data.sessions.push({ token, teacherId: teacher.id, createdAt: new Date().toISOString() });
  db.save();
  res.json({ token, teacher: pub(teacher) });
});

// 이미 가입한 선생님 로그인: 비밀번호(4자리)만 입력해도 되고, 이름을 함께 입력해도 돼요.
// 이름을 함께 입력하면 이름+비밀번호가 둘 다 맞아야 로그인됩니다.
app.post('/api/login', (req, res) => {
  const { pin, name } = req.body;
  if (!isValidPin(pin)) return res.status(400).json({ error: '숫자 4자리를 입력해주세요.' });

  let candidates = db.data.teachers.filter((t) => t.pin === pin);
  if (name && name.trim()) {
    const trimmedName = name.trim();
    candidates = candidates.filter((t) => t.name === trimmedName);
  }
  const teacher = candidates[0];

  if (!teacher) {
    return res.status(404).json({ error: '이름 또는 비밀번호가 일치하지 않아요.' });
  }

  const token = makeToken();
  db.data.sessions.push({ token, teacherId: teacher.id, createdAt: new Date().toISOString() });
  db.save();
  res.json({ token, teacher: pub(teacher) });
});

app.get('/api/me', auth, (req, res) => res.json(pub(req.teacher)));

// 비밀번호(4자리) 변경
app.post('/api/me/pin', auth, (req, res) => {
  const { newPin } = req.body;
  if (!isValidPin(newPin)) return res.status(400).json({ error: '비밀번호는 숫자 4자리여야 해요.' });
  if (db.data.teachers.some((t) => t.pin === newPin && t.id !== req.teacher.id)) {
    return res.status(400).json({ error: '이미 사용 중인 비밀번호예요.' });
  }
  req.teacher.pin = newPin;
  db.save();
  res.json({ ok: true });
});

// ---------- 수업(시간표) 관련 ----------

function classWithTeachers(cls) {
  const assigns = db.data.classTeachers.filter((ct) => ct.classId === cls.id);
  const teachers = assigns.map((a) => ({
    ...pub(db.data.teachers.find((t) => t.id === a.teacherId)),
    isResponsible: a.isResponsible,
    status: a.status, // 'approved' 또는 'pending'
    assignmentId: a.id,
  }));
  const approvedCount = teachers.filter((t) => t.status === 'approved').length;
  // 최소 필요 인원 계산은 하지 않음 (반이나 시기마다 기준이 달라서 관리 항목에서 제외함)
  // 대신 "현재 몇 명이 배정되어 있는지"만 보여줌
  return {
    ...cls,
    teachers,
    approvedCount,
  };
}

// 전체 시간표 보기 (로그인한 사람 누구나)
app.get('/api/classes', auth, (req, res) => {
  res.json(db.data.classes.map(classWithTeachers));
});

// 내가 배정된 수업만 보기
app.get('/api/me/classes', auth, (req, res) => {
  const myClassIds = db.data.classTeachers
    .filter((ct) => ct.teacherId === req.teacher.id && ct.status === 'approved')
    .map((ct) => ct.classId);
  res.json(db.data.classes.filter((c) => myClassIds.includes(c.id)).map(classWithTeachers));
});

// 수업 신청하기 (승인 대기 상태로 들어감)
app.post('/api/classes/:id/request', auth, (req, res) => {
  const classId = Number(req.params.id);
  const cls = db.data.classes.find((c) => c.id === classId);
  if (!cls) return res.status(404).json({ error: '수업을 찾을 수 없어요.' });
  const existing = db.data.classTeachers.find(
    (ct) => ct.classId === classId && ct.teacherId === req.teacher.id
  );
  if (existing) return res.status(400).json({ error: '이미 신청했거나 배정된 수업이에요.' });
  db.data.classTeachers.push({
    id: db.nextId('classTeachers'),
    classId,
    teacherId: req.teacher.id,
    isResponsible: false,
    status: 'pending',
    requestedAt: new Date().toISOString(),
  });
  db.save();
  res.json({ ok: true });
});

// 내가 신청 취소하기 (아직 승인 전일 때만)
app.delete('/api/classes/:id/request', auth, (req, res) => {
  const classId = Number(req.params.id);
  const idx = db.data.classTeachers.findIndex(
    (ct) => ct.classId === classId && ct.teacherId === req.teacher.id && ct.status === 'pending'
  );
  if (idx === -1) return res.status(404).json({ error: '취소할 수 있는 신청이 없어요.' });
  db.data.classTeachers.splice(idx, 1);
  db.save();
  res.json({ ok: true });
});

// ---------- 첨삭 기록 (서면/대면, 정산용) ----------
// 학생 답안지를 배정받으면 서면첨삭은 무조건 하는 것으로 봄 -> 기록 하나 = 서면첨삭 1건
// 그 학생을 따로 불러서 대면으로도 첨삭했으면 inPerson을 true로 표시
// 단가: 서면 9,000원(공통) / 대면은 기실방 4,000원, 그 외(실전반·연세대집중반 등) 5,000원

const WRITTEN_RATE = 9000;
function inPersonRateFor(className) {
  return className === '기실방' ? 4000 : 5000;
}

function recordWithClass(rec) {
  const cls = db.data.classes.find((c) => c.id === rec.classId);
  return { ...rec, class: cls || null };
}

// 이번 달(또는 지정한 달)의 내 첨삭 기록 + 정산 요약
app.get('/api/me/records', auth, (req, res) => {
  const month = (req.query.month || new Date().toISOString().slice(0, 7)); // 'YYYY-MM'
  const myRecords = db.data.records
    .filter((r) => r.teacherId === req.teacher.id && r.date.startsWith(month))
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  let writtenCount = 0;
  let inPersonCount4000 = 0;
  let inPersonCount5000 = 0;

  const withClass = myRecords.map((r) => {
    writtenCount += 1;
    const cls = db.data.classes.find((c) => c.id === r.classId);
    if (r.inPerson) {
      const rate = inPersonRateFor(cls ? cls.className : '');
      if (rate === 4000) inPersonCount4000 += 1;
      else inPersonCount5000 += 1;
    }
    return { ...r, class: cls || null };
  });

  const totalPay = writtenCount * WRITTEN_RATE + inPersonCount4000 * 4000 + inPersonCount5000 * 5000;

  res.json({
    month,
    records: withClass,
    summary: {
      writtenCount,
      writtenRate: WRITTEN_RATE,
      inPersonCount4000,
      inPersonCount5000,
      totalPay,
    },
  });
});

function alreadyRecorded(teacherId, classId, date, studentName) {
  return db.data.records.some(
    (r) => r.teacherId === teacherId && r.classId === classId && r.date === date && r.studentName === studentName
  );
}

// 새 기록 추가 (학생 이름 하나 = 서면첨삭 1건, 대면 여부는 기본 false)
// 나중에 한두 명만 추가/누락분을 챙길 때도 이 endpoint를 그대로 씀
app.post('/api/records', auth, (req, res) => {
  const { classId, date, studentName } = req.body;
  if (!classId || !date || !studentName || !studentName.trim()) {
    return res.status(400).json({ error: '수업, 날짜, 학생 이름을 모두 입력해주세요.' });
  }
  const cls = db.data.classes.find((c) => c.id === Number(classId));
  if (!cls) return res.status(404).json({ error: '수업을 찾을 수 없어요.' });

  const trimmedName = studentName.trim();
  if (alreadyRecorded(req.teacher.id, Number(classId), date, trimmedName)) {
    return res.status(400).json({ error: `${trimmedName} 학생은 이미 등록되어 있어요.` });
  }

  const record = {
    id: db.nextId('records'),
    teacherId: req.teacher.id,
    classId: Number(classId),
    date, // 'YYYY-MM-DD'
    studentName: trimmedName,
    inPerson: false,
    createdAt: new Date().toISOString(),
  };
  db.data.records.push(record);
  db.save();
  res.json(recordWithClass(record));
});

// 여러 학생을 한 번에 추가 (보통 7~10명을 한꺼번에 배정받으니까 이걸로 한 번에 등록)
// 이미 등록된 이름은 건너뛰고, 새로 등록된 것만 만들어줌
app.post('/api/records/bulk', auth, (req, res) => {
  const { classId, date, studentNames } = req.body;
  if (!classId || !date || !Array.isArray(studentNames) || !studentNames.length) {
    return res.status(400).json({ error: '수업, 날짜, 학생 이름 목록을 확인해주세요.' });
  }
  const cls = db.data.classes.find((c) => c.id === Number(classId));
  if (!cls) return res.status(404).json({ error: '수업을 찾을 수 없어요.' });

  const created = [];
  const skipped = [];
  // 중복 이름이 리스트 안에 여러 번 있어도 한 번만 등록되게 함
  const seenThisBatch = new Set();

  for (const raw of studentNames) {
    const name = String(raw).trim();
    if (!name) continue;
    if (seenThisBatch.has(name) || alreadyRecorded(req.teacher.id, Number(classId), date, name)) {
      skipped.push(name);
      continue;
    }
    seenThisBatch.add(name);
    const record = {
      id: db.nextId('records'),
      teacherId: req.teacher.id,
      classId: Number(classId),
      date,
      studentName: name,
      inPerson: false,
      createdAt: new Date().toISOString(),
    };
    db.data.records.push(record);
    created.push(recordWithClass(record));
  }
  db.save();
  res.json({ created, skipped });
});

// 대면첨삭 여부 수정 (본인 기록만)
app.put('/api/records/:id', auth, (req, res) => {
  const record = db.data.records.find((r) => r.id === Number(req.params.id));
  if (!record) return res.status(404).json({ error: '기록을 찾을 수 없어요.' });
  if (record.teacherId !== req.teacher.id) return res.status(403).json({ error: '본인 기록만 수정할 수 있어요.' });
  if (typeof req.body.inPerson === 'boolean') record.inPerson = req.body.inPerson;
  if (typeof req.body.studentName === 'string' && req.body.studentName.trim()) {
    record.studentName = req.body.studentName.trim();
  }
  db.save();
  res.json(recordWithClass(record));
});

// 기록 삭제 (본인 기록만)
app.delete('/api/records/:id', auth, (req, res) => {
  const record = db.data.records.find((r) => r.id === Number(req.params.id));
  if (!record) return res.status(404).json({ error: '기록을 찾을 수 없어요.' });
  if (record.teacherId !== req.teacher.id) return res.status(403).json({ error: '본인 기록만 삭제할 수 있어요.' });
  db.data.records = db.data.records.filter((r) => r.id !== record.id);
  db.save();
  res.json({ ok: true });
});

// ---------- 관리자 전용 ----------

// 학생 이름으로 첨삭 기록 검색 -> 어느 선생님이 그 학생을 언제 첨삭했는지 바로 찾기
// "7/21 목동월2 수업의 OOO 학생 첨삭한 선생님 연락주세요" 같은 문의에 바로 답할 수 있게 해줌
app.get('/api/admin/records/search', auth, adminOnly, (req, res) => {
  const q = (req.query.studentName || '').trim();
  if (!q) return res.json([]);
  const matches = db.data.records.filter((r) => r.studentName.includes(q));
  const result = matches
    .map((r) => {
      const cls = db.data.classes.find((c) => c.id === r.classId);
      const teacher = db.data.teachers.find((t) => t.id === r.teacherId);
      return {
        id: r.id,
        date: r.date,
        studentName: r.studentName,
        inPerson: r.inPerson,
        teacherName: teacher ? teacher.name : '(삭제된 선생님)',
        class: cls || null,
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  res.json(result);
});

// 승인 대기 중인 신청 목록
app.get('/api/admin/requests', auth, adminOnly, (req, res) => {
  const pending = db.data.classTeachers.filter((ct) => ct.status === 'pending');
  res.json(
    pending.map((ct) => ({
      id: ct.id,
      requestedAt: ct.requestedAt,
      teacher: pub(db.data.teachers.find((t) => t.id === ct.teacherId)),
      class: db.data.classes.find((c) => c.id === ct.classId),
    }))
  );
});

app.post('/api/admin/requests/:id/approve', auth, adminOnly, (req, res) => {
  const ct = db.data.classTeachers.find((c) => c.id === Number(req.params.id));
  if (!ct) return res.status(404).json({ error: '요청을 찾을 수 없어요.' });
  ct.status = 'approved';
  db.save();
  res.json({ ok: true });
});

app.post('/api/admin/requests/:id/reject', auth, adminOnly, (req, res) => {
  const idx = db.data.classTeachers.findIndex((c) => c.id === Number(req.params.id));
  if (idx === -1) return res.status(404).json({ error: '요청을 찾을 수 없어요.' });
  db.data.classTeachers.splice(idx, 1);
  db.save();
  res.json({ ok: true });
});

// ---------- 관리자: 첨삭진(선생님) 관리 ----------
// 총괄관리자가 이름을 미리 등록해둬야, 그 이름으로 첫 로그인(가입)이 가능해요.

app.get('/api/admin/teachers', auth, adminOnly, (req, res) => {
  res.json(
    db.data.teachers.map((t) => ({
      id: t.id,
      name: t.name,
      role: t.role,
      claimed: t.pin !== null, // true면 이미 본인이 비밀번호를 정해서 가입 완료한 상태
    }))
  );
});

// 새 선생님 이름 등록 (아직 비밀번호는 없음 - 본인이 처음 로그인할 때 직접 정함)
app.post('/api/admin/teachers', auth, adminOnly, (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: '이름을 입력해주세요.' });
  const trimmedName = name.trim();
  if (db.data.teachers.some((t) => t.name === trimmedName)) {
    return res.status(400).json({ error: '이미 등록된 이름이에요.' });
  }
  const teacher = {
    id: db.nextId('teachers'),
    name: trimmedName,
    pin: null,
    role: 'teacher',
    createdAt: new Date().toISOString(),
  };
  db.data.teachers.push(teacher);
  db.save();
  res.json({ id: teacher.id, name: teacher.name, role: teacher.role, claimed: false });
});

// 선생님 삭제 (그 선생님의 수업 배정도 함께 정리됨)
app.delete('/api/admin/teachers/:id', auth, adminOnly, (req, res) => {
  const id = Number(req.params.id);
  const teacher = db.data.teachers.find((t) => t.id === id);
  if (!teacher) return res.status(404).json({ error: '선생님을 찾을 수 없어요.' });

  const adminCount = db.data.teachers.filter((t) => t.role === 'admin').length;
  if (teacher.role === 'admin' && adminCount <= 1) {
    return res.status(400).json({ error: '마지막 남은 관리자 계정은 삭제할 수 없어요.' });
  }

  db.data.teachers = db.data.teachers.filter((t) => t.id !== id);
  db.data.classTeachers = db.data.classTeachers.filter((ct) => ct.teacherId !== id);
  db.data.sessions = db.data.sessions.filter((s) => s.teacherId !== id);
  db.save();
  res.json({ ok: true });
});

// 관리자 권한 부여/해제
app.post('/api/admin/teachers/:id/role', auth, adminOnly, (req, res) => {
  const id = Number(req.params.id);
  const { role } = req.body;
  if (!['admin', 'teacher'].includes(role)) {
    return res.status(400).json({ error: '역할 값이 올바르지 않아요.' });
  }
  const teacher = db.data.teachers.find((t) => t.id === id);
  if (!teacher) return res.status(404).json({ error: '선생님을 찾을 수 없어요.' });

  const adminCount = db.data.teachers.filter((t) => t.role === 'admin').length;
  if (teacher.role === 'admin' && role !== 'admin' && adminCount <= 1) {
    return res.status(400).json({ error: '마지막 남은 관리자 권한은 해제할 수 없어요.' });
  }
  teacher.role = role;
  db.save();
  res.json({ ok: true });
});

function buildClassFromBody(body, existing = {}) {
  const { weekday, timeStart, timeEnd, location, room, className, studentCount, startInfo, notes } = body;
  if (!weekday || !timeStart || !timeEnd || !location || !className || !studentCount) return null;
  return {
    ...existing,
    weekday,
    timeStart,
    timeEnd,
    location,
    room: room || '',
    className,
    studentCount: Number(studentCount),
    startInfo: startInfo || '',
    notes: notes || '',
  };
}

// 새 수업 만들기
app.post('/api/admin/classes', auth, adminOnly, (req, res) => {
  const built = buildClassFromBody(req.body);
  if (!built) return res.status(400).json({ error: '요일/시간/장소/수업명/인원을 확인해주세요.' });
  const cls = { id: db.nextId('classes'), ...built };
  db.data.classes.push(cls);
  db.save();
  res.json(classWithTeachers(cls));
});

// 수업 정보 수정 (학생 수, 시간, 장소 등 - 여기서 바로 고치면 모두에게 즉시 반영됨)
app.put('/api/admin/classes/:id', auth, adminOnly, (req, res) => {
  const cls = db.data.classes.find((c) => c.id === Number(req.params.id));
  if (!cls) return res.status(404).json({ error: '수업을 찾을 수 없어요.' });
  const built = buildClassFromBody(req.body, cls);
  if (!built) return res.status(400).json({ error: '요일/시간/장소/수업명/인원을 확인해주세요.' });
  Object.assign(cls, built);
  db.save();
  res.json(classWithTeachers(cls));
});

// 수업 삭제
app.delete('/api/admin/classes/:id', auth, adminOnly, (req, res) => {
  const classId = Number(req.params.id);
  db.data.classes = db.data.classes.filter((c) => c.id !== classId);
  db.data.classTeachers = db.data.classTeachers.filter((ct) => ct.classId !== classId);
  db.save();
  res.json({ ok: true });
});

// 관리자가 직접 특정 선생님을 특정 수업에 배정 (신청/승인 절차 없이 바로)
app.post('/api/admin/classes/:id/assign', auth, adminOnly, (req, res) => {
  const classId = Number(req.params.id);
  const { teacherId, isResponsible } = req.body;
  if (!db.data.classes.find((c) => c.id === classId)) return res.status(404).json({ error: '수업을 찾을 수 없어요.' });
  if (!db.data.teachers.find((t) => t.id === teacherId)) return res.status(404).json({ error: '선생님을 찾을 수 없어요.' });
  let ct = db.data.classTeachers.find((c) => c.classId === classId && c.teacherId === teacherId);
  if (ct) {
    ct.status = 'approved';
    ct.isResponsible = !!isResponsible;
  } else {
    db.data.classTeachers.push({
      id: db.nextId('classTeachers'),
      classId,
      teacherId,
      isResponsible: !!isResponsible,
      status: 'approved',
      requestedAt: new Date().toISOString(),
    });
  }
  db.save();
  res.json({ ok: true });
});

// 배정 해제
app.delete('/api/admin/classes/:classId/teachers/:teacherId', auth, adminOnly, (req, res) => {
  const classId = Number(req.params.classId);
  const teacherId = Number(req.params.teacherId);
  db.data.classTeachers = db.data.classTeachers.filter(
    (ct) => !(ct.classId === classId && ct.teacherId === teacherId)
  );
  db.save();
  res.json({ ok: true });
});

// 새 학기/새 두 달치 시간표 파일이 나왔을 때 쓰는 기능.
// 수업 목록(요일/시간/장소/학생수 등)을 코드에 있는 최신 데이터로 통째로 교체하고,
// 그 안에 적힌 이름들로 배정까지 자동으로 다시 채워줌. 선생님 로그인 계정은 그대로 유지됨.
app.post('/api/admin/reload-schedule', auth, adminOnly, (req, res) => {
  const newTeacherNames = db.resetClassesToSeed();
  db.save();
  res.json({ classCount: db.data.classes.length, newTeacherNames });
});

// 완전 초기화: 선생님 계정 전부(관리자 포함), 수업, 배정을 지우고 처음 상태로 되돌림.
// 계정 모델이 바뀌었을 때(마이그레이션) 등 정말 필요할 때만 쓰는 기능.
app.post('/api/admin/factory-reset', auth, adminOnly, (req, res) => {
  db.factoryReset();
  res.json({ ok: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`서버 실행 중: http://localhost:${PORT}`));
