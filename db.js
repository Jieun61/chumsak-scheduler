// 아주 단순한 "데이터베이스" 입니다.
// 복잡한 DB 프로그램 대신, data/db.json 이라는 파일 하나에 모든 정보를 저장합니다.
// (교사 수가 적고 동시 접속이 많지 않은 소규모 팀용 도구라 이 정도면 충분합니다)

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'db.json');

// 최초 실행 시(또는 "최신 시간표로 업데이트" 버튼을 눌렀을 때) 들어가는 7~8월 시간표 데이터
// 2027학년도 김윤환 논술 7,8월 정규반 일정표_14차 파일 내용을 그대로 옮긴 것
const SEED_CLASSES = [
  { weekday: '월', timeStart: '14:30', timeEnd: '16:30', location: '대치 카이로스', room: '201호', className: '기실방', studentCount: 27, startInfo: '7/20 개강 (4주)', notes: '', existingNote: '김지원T, 김지희, 이지은' },
  { weekday: '화', timeStart: '14:30', timeEnd: '16:30', location: '목동 시대인재 W관', room: '201호', className: '기실방', studentCount: 62, startInfo: '7/21 개강 (4주)', notes: '', existingNote: '김지원T, 김지희, 김민주, 기희진, 임해창, 허윤서' },
  { weekday: '수', timeStart: '14:30', timeEnd: '16:30', location: '분당 시대인재', room: '802호', className: '기실방', studentCount: 20, startInfo: '7/22 개강 (4주)', notes: '', existingNote: '권준형T, 김지희' },
  { weekday: '금', timeStart: '14:30', timeEnd: '16:30', location: '대치 시대인재 N관', room: '104호', className: '기실방', studentCount: 71, startInfo: '7/24 개강 (4주)', notes: '', existingNote: '최유설T, 김세현, 김지민, 정주승, 기희진, 허윤서, 송해연' },
  { weekday: '토', timeStart: '08:30', timeEnd: '10:50', location: '대치 시대인재 N관', room: '104호', className: '연세대집중반', studentCount: 72, startInfo: '7/11 재개강', notes: '', existingNote: '정주승T, 김지희, 김민혁, 이지은, 안중석, 강민서, 기희진' },
  { weekday: '토', timeStart: '12:00', timeEnd: '14:20', location: '대치 명인학원', room: '601호', className: '실전반', studentCount: 12, startInfo: '7/11 개강', notes: '', existingNote: '안중석/박평호T, 이지환' },
  { weekday: '토', timeStart: '14:00', timeEnd: '16:20', location: '대치 카이로스', room: '201호', className: '실전반', studentCount: 37, startInfo: '7/11 개강', notes: '', existingNote: '박평호T, 김민혁, 정주승, 김민주' },
  { weekday: '일', timeStart: '08:30', timeEnd: '10:50', location: '분당 시대인재', room: '802호', className: '실전반', studentCount: 35, startInfo: '7/12 재개강', notes: '8/2 - 최지영X/박희경O · 8/9 - 최지영X/김세현O', existingNote: '나선T, 최지영, 정주승, 남민정' },
  { weekday: '일', timeStart: '14:30', timeEnd: '16:30', location: '대치 카이로스', room: '201호', className: '기실방', studentCount: 37, startInfo: '7/12 개강 (5주)', notes: '', existingNote: '김지원T, 정주승, 송해연, 이지은' },
  { weekday: '월', timeStart: '18:00', timeEnd: '20:20', location: '목동 시대인재 W관', room: '202호', className: '실전반', studentCount: 56, startInfo: '7/6 재개강', notes: '', existingNote: '김민이T, 천주원, 김지희, 유경현, 민지영, 임해창' },
  { weekday: '화', timeStart: '18:00', timeEnd: '20:20', location: '목동 시대인재 W관', room: '202호', className: '실전반', studentCount: 51, startInfo: '7/7 재개강', notes: '', existingNote: '안중석T, 김지원, 유경현, 임해창, 허윤서' },
  { weekday: '수', timeStart: '18:00', timeEnd: '20:20', location: '분당 시대인재', room: '802호', className: '실전반', studentCount: 28, startInfo: '7/8 재개강', notes: '7/29 - 최지영X, 나선X/정주승O, 김세현O · 8/5 - 최지영X/김세현O', existingNote: '나선T, 최지영, 권준형' },
  { weekday: '목', timeStart: '18:00', timeEnd: '20:20', location: '대치 시대인재 N관', room: '303호', className: '실전반', studentCount: 54, startInfo: '7/9 재개강', notes: '', existingNote: '박평호T, 김세현, 김지민, 조성원, 라아영, 이지환' },
  { weekday: '금', timeStart: '18:00', timeEnd: '20:20', location: '대치 시대인재 N관', room: '104호', className: '실전반', studentCount: 57, startInfo: '7/10 재개강', notes: '', existingNote: '정주승T, 김세현, 김지민, 유경현, 김민주, 임해창' },
  { weekday: '토', timeStart: '18:00', timeEnd: '20:20', location: '목동 시대인재(본관) 예술인회관', room: '606호', className: '실전반', studentCount: 60, startInfo: '7/11 재개강', notes: '', existingNote: '권준형T, 안중석, 김민이, 이지은, 정주승, 김민주' },
  { weekday: '일', timeStart: '18:00', timeEnd: '20:20', location: '목동 시대인재 W관', room: '202호', className: '실전반', studentCount: 48, startInfo: '7/12 재개강', notes: '7/26, 8/2 - 박희경 대타 / 8/9~ 김세현 대타', existingNote: '이경근T, 천주원, 김지민, 이지은, 김민주' },
];

// 총괄관리자 권한을 가질 사람 이름. 이 이름으로 가입하면 자동으로 관리자 권한이 부여됨.
const HEAD_ADMIN_NAME = '이경근';

// "김지원T, 김지희" 같은 텍스트를 [{name, isResponsible}] 배열로 바꿔줌
// "안중석/박평호T" 처럼 "/"로 묶인 건 대체 인원 표시로 보고 각각 분리함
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

let data;

// 이름으로 선생님을 찾고, 없으면 "아직 가입 전(pin: null)" 상태로 새로 만듦
function findOrCreateTeacher(name) {
  let teacher = data.teachers.find((t) => t.name === name);
  let isNew = false;
  if (!teacher) {
    data.counters.teachers += 1;
    teacher = {
      id: data.counters.teachers,
      name,
      pin: null, // null이면 "아직 본인이 비밀번호를 정하지 않은(가입 전)" 상태
      role: name === HEAD_ADMIN_NAME ? 'admin' : 'teacher',
      createdAt: new Date().toISOString(),
    };
    data.teachers.push(teacher);
    isNew = true;
  } else if (name === HEAD_ADMIN_NAME && teacher.role !== 'admin') {
    teacher.role = 'admin';
  }
  return { teacher, isNew };
}

// 수업들의 existingNote를 읽어서 선생님 계정(없으면 가입 전 상태로 생성)과 배정을 채움
// 반환값: 이번에 새로 만들어진 선생님 이름 목록
function seedAssignmentsFromClasses() {
  const newNames = [];
  for (const cls of data.classes) {
    const parsed = parseExistingNote(cls.existingNote);
    for (const { name, isResponsible } of parsed) {
      const { teacher, isNew } = findOrCreateTeacher(name);
      if (isNew) newNames.push(name);

      let ct = data.classTeachers.find((c) => c.classId === cls.id && c.teacherId === teacher.id);
      if (!ct) {
        data.counters.classTeachers += 1;
        data.classTeachers.push({
          id: data.counters.classTeachers,
          classId: cls.id,
          teacherId: teacher.id,
          isResponsible,
          status: 'approved',
          requestedAt: new Date().toISOString(),
        });
      } else if (isResponsible && !ct.isResponsible) {
        ct.isResponsible = true;
      }
    }
  }
  return newNames;
}

function buildFreshData() {
  data = {
    teachers: [],
    classes: [],
    classTeachers: [],
    sessions: [],
    records: [], // 첨삭(서면/대면) 기록
    counters: { teachers: 0, classes: 0, classTeachers: 0, records: 0 },
  };
  for (const c of SEED_CLASSES) {
    data.counters.classes += 1;
    data.classes.push({ id: data.counters.classes, ...c });
  }
  seedAssignmentsFromClasses();
}

// 관리자가 "최신 시간표로 업데이트" 버튼을 누르면 실행됨.
// 수업 목록과 배정을 SEED_CLASSES 기준으로 다시 만듦. (선생님 로그인 계정은 그대로 유지)
function resetClassesToSeed() {
  data.classes = [];
  data.classTeachers = [];
  data.counters.classes = 0;
  data.counters.classTeachers = 0;
  for (const c of SEED_CLASSES) {
    data.counters.classes += 1;
    data.classes.push({ id: data.counters.classes, ...c });
  }
  return seedAssignmentsFromClasses();
}

// 완전 초기화: 선생님 계정, 로그인 세션, 수업, 배정을 전부 지우고 처음 상태로 되돌림
function factoryReset() {
  buildFreshData();
  save();
}

function load() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    buildFreshData();
    save();
  } else {
    data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    // 예전 버전 데이터 파일에는 records가 없을 수 있어서 안전하게 채워줌
    if (!data.records) data.records = [];
    if (!data.counters.records) data.counters.records = 0;
  }
  return data;
}

function save() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function nextId(collection) {
  data.counters[collection] = (data.counters[collection] || 0) + 1;
  return data.counters[collection];
}

load();

module.exports = {
  get data() { return data; },
  set data(v) { data = v; },
  save,
  nextId,
  resetClassesToSeed,
  factoryReset,
};
