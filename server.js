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

// ---------- 회원가입 / 로그인 ----------

// 처음 오는 선생님: 이름 + 4자리 비밀번호로 가입
app.post('/api/signup', (req, res) => {
  const { name, pin } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: '이름을 입력해주세요.' });
  if (!isValidPin(pin)) return res.status(400).json({ error: '비밀번호는 숫자 4자리여야 해요.' });
  if (db.data.teachers.some((t) => t.pin === pin)) {
    return res.status(400).json({ error: '이미 사용 중인 비밀번호예요. 다른 4자리 숫자를 골라주세요.' });
  }
  const teacher = {
    id: db.nextId('teachers'),
    name: name.trim(),
    pin,
    role: 'teacher',
    createdAt: new Date().toISOString(),
  };
  db.data.teachers.push(teacher);
  const token = makeToken();
  db.data.sessions.push({ token, teacherId: teacher.id, createdAt: new Date().toISOString() });
  db.save();
  res.json({ token, teacher: pub(teacher) });
});

// 이미 가입한 선생님: 4자리 비밀번호만 입력하면 로그인
app.post('/api/login', (req, res) => {
  const { pin } = req.body;
  if (!isValidPin(pin)) return res.status(400).json({ error: '숫자 4자리를 입력해주세요.' });
  const teacher = db.data.teachers.find((t) => t.pin === pin);
  if (!teacher) {
    return res.status(404).json({ error: '등록되지 않은 비밀번호예요. 처음이시면 이름도 함께 입력해주세요.' });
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

// ---------- 관리자 전용 ----------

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

// 전체 선생님 목록 (관리자가 수동 배정할 때 선택하기 위함)
// pin, pinIsTemporary도 함께 내려줘서 "아직 로그인 안 한 선생님"을 관리자가 확인할 수 있게 함
app.get('/api/admin/teachers', auth, adminOnly, (req, res) => {
  res.json(
    db.data.teachers.map((t) => ({
      id: t.id,
      name: t.name,
      role: t.role,
      pin: t.pin,
      pinIsTemporary: !!t.pinIsTemporary,
    }))
  );
});

// ---------- 기존(사진) 시간표에 적혀있던 배정을 실제 계정/배정으로 변환 ----------
// existingNote 예: "김지원T, 김지희, 이지은" 또는 "안중석/박평호T, 이지환"
// -> 이름이 T로 끝나면 책임(T) 선생님, "/"는 대체 인원 표시로 보고 각각 분리

function genUniquePin() {
  let pin;
  do {
    pin = String(Math.floor(1000 + Math.random() * 9000));
  } while (db.data.teachers.some((t) => t.pin === pin));
  return pin;
}

function parseExistingNote(note) {
  if (!note) return [];
  return note
    .split(',')
    .flatMap((seg) => {
      seg = seg.trim();
      if (!seg) return [];
      const parts = seg.includes('/') ? seg.split('/') : [seg];
      return parts.map((p) => {
        p = p.trim();
        const isResponsible = /T$/.test(p);
        const name = p.replace(/T$/, '').trim();
        return { name, isResponsible };
      });
    })
    .filter((x) => x.name);
}

// 한 수업의 existingNote를 실제 계정+배정으로 반영. 이미 있는 이름이면 계정을 재사용.
function importForClass(cls) {
  const parsed = parseExistingNote(cls.existingNote);
  const result = [];
  for (const { name, isResponsible } of parsed) {
    let teacher = db.data.teachers.find((t) => t.name === name);
    let isNewAccount = false;
    let showPin = null;

    if (!teacher) {
      const pin = genUniquePin();
      teacher = {
        id: db.nextId('teachers'),
        name,
        pin,
        role: 'teacher',
        pinIsTemporary: true, // 선생님이 아직 직접 정한 비밀번호가 아니라는 표시
        createdAt: new Date().toISOString(),
      };
      db.data.teachers.push(teacher);
      isNewAccount = true;
      showPin = pin;
    } else if (teacher.pinIsTemporary) {
      showPin = teacher.pin; // 아직 임시 비밀번호 상태면 다시 보여줌 (관리자가 전달할 수 있게)
    }

    let ct = db.data.classTeachers.find((c) => c.classId === cls.id && c.teacherId === teacher.id);
    if (!ct) {
      db.data.classTeachers.push({
        id: db.nextId('classTeachers'),
        classId: cls.id,
        teacherId: teacher.id,
        isResponsible,
        status: 'approved',
        requestedAt: new Date().toISOString(),
      });
    } else if (isResponsible && !ct.isResponsible) {
      ct.isResponsible = true;
    }

    result.push({ name: teacher.name, isNewAccount, pin: showPin, isResponsible });
  }
  return result;
}

// 수업 하나만 반영
app.post('/api/admin/classes/:id/import-existing', auth, adminOnly, (req, res) => {
  const cls = db.data.classes.find((c) => c.id === Number(req.params.id));
  if (!cls) return res.status(404).json({ error: '수업을 찾을 수 없어요.' });
  const result = importForClass(cls);
  db.save();
  res.json({ classId: cls.id, teachers: result });
});

// 전체 수업 한 번에 반영 (수업 목록/학생수는 그대로 두고, 배정만 다시 채워 넣음)
app.post('/api/admin/import-existing-all', auth, adminOnly, (req, res) => {
  const results = db.data.classes.map((cls) => ({ classId: cls.id, teachers: importForClass(cls) }));
  db.save();
  res.json(results);
});

// 새 학기/새 두 달치 시간표 파일이 나왔을 때 쓰는 기능.
// 수업 목록(요일/시간/장소/학생수 등)을 코드에 있는 최신 데이터(SEED_CLASSES)로 통째로 교체하고,
// 그 안에 적힌 이름들로 배정까지 자동으로 다시 채워줌. 선생님 로그인 계정은 그대로 유지됨.
app.post('/api/admin/reload-schedule', auth, adminOnly, (req, res) => {
  db.resetClassesToSeed();
  const results = db.data.classes.map((cls) => ({ classId: cls.id, teachers: importForClass(cls) }));
  db.save();
  res.json({ classCount: db.data.classes.length, results });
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

// 수업 정보 수정 (시간표 변경 시 여기서 바로 고치면 모두에게 즉시 반영됨)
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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`서버 실행 중: http://localhost:${PORT}`));
