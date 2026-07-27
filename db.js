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
  { weekday: '토', timeStart: '18:00', timeEnd: '20:20', location: '목동 시대인재(본관) 예술인회관', room: '606호', className: '실전반', studentCount: 60, startInfo: '7/11 재개강', notes: '+1명 추가 필요', existingNote: '권준형T, 안중석, 김민이, 이지은, 정주승, 김민주' },
  { weekday: '일', timeStart: '18:00', timeEnd: '20:20', location: '목동 시대인재 W관', room: '202호', className: '실전반', studentCount: 48, startInfo: '7/12 재개강', notes: '7/26, 8/2 - 박희경 대타 / 8/9~ 김세현 대타', existingNote: '이경근T, 천주원, 김지민, 이지은, 김민주' },
];

// 관리자가 "최신 시간표로 업데이트" 버튼을 누르면 실행됨.
// 수업 목록과 배정을 전부 SEED_CLASSES 기준으로 다시 만듦. (선생님 로그인 계정은 그대로 유지)
function resetClassesToSeed() {
  data.classes = [];
  data.classTeachers = [];
  data.counters.classes = 0;
  data.counters.classTeachers = 0;
  for (const c of SEED_CLASSES) {
    data.counters.classes += 1;
    data.classes.push({ id: data.counters.classes, ...c });
  }
}

function defaultData() {
  const data = {
    teachers: [],
    classes: [],
    classTeachers: [],
    sessions: [],
    counters: { teachers: 0, classes: 0, classTeachers: 0 },
  };

  // 총괄 관리자 계정을 하나 미리 만들어둡니다.
  // 처음 로그인 후 반드시 비밀번호(4자리)를 바꿔주세요! (내 정보 > 비밀번호 변경)
  data.counters.teachers += 1;
  data.teachers.push({
    id: data.counters.teachers,
    name: '총괄관리자',
    pin: '1004',
    role: 'admin',
    createdAt: new Date().toISOString(),
  });

  for (const c of SEED_CLASSES) {
    data.counters.classes += 1;
    data.classes.push({ id: data.counters.classes, ...c });
  }

  return data;
}

let data;

function load() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    data = defaultData();
    save();
  } else {
    data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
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
};
