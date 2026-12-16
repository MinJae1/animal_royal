// 동물 배틀로얄 - 다중 접속 서버 (외부 패키지 없음, Node 18+)
// 실행: node server.js  →  http://localhost:3000
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

// ───────────────────────── 게임 데이터 ─────────────────────────
// mul: 데미지 배수, add: 데미지 가산, armor: 방어구(무기와 동시 착용), gun: 총기류, knife: 칼류
const WEAPONS = {
  '닭뼈': {}, '머리빗': {}, '머리핀': {}, '손톱깎이': {}, '안경': {}, '이쑤시개': {},
  '권총': { mul: 2, gun: true }, '석궁': { mul: 2 }, '수류탄': { mul: 2 }, '영산': { mul: 2 },
  '장총': { mul: 2, gun: true }, '저격소총': { mul: 2, gun: true }, '기관총': { mul: 3, gun: true }, '엽총': { mul: 3, gun: true },
  '거울파편': { add: 1 }, '고드름': { add: 1 }, '물총': { add: 1 }, '배드민턴채': { add: 1 }, '짱돌': { add: 1 }, '커터칼': { add: 1, knife: true },
  '포크': { add: 1 }, '핑킹가위': { add: 1 }, '강철검': { add: 10, knife: true }, '곡괭이': { add: 10 }, '보검': { add: 10, knife: true },
  '양궁': { add: 10 }, '회칼': { add: 10, knife: true }, '노트북': { add: 1 }, '당구큐대': { add: 1 }, '맥주병': { add: 1 },
  '식칼': { add: 3, knife: true }, '지팡이': { add: 3 }, '표창': { add: 3, knife: true }, '하이힐': { add: 3 }, '민법전서': { add: 5 },
  '강철야구배트': { add: 5 }, '골프채': { add: 5 }, '낫': { add: 3, knife: true }, '단도': { add: 3, knife: true }, '데세랄카메라': { add: 5 },
  '돈봉투': { add: 5 }, '쇠파이프': { add: 5 },
  '전기충격기': { special: 'stun', note: '전투마다 첫 공격 후 한 번 더 공격 (상대 잠시 기절)' },
  '대포': { special: 'cannon', note: '전투마다 첫 데미지 ×5, 나머지는 보정 없음' },
  '천사의 보호': { armor: 'angel', note: '한 번에 40 이상 들어오는 데미지를 모두 흡수' },
  '무릎보호대': { armor: 'knee', note: '받는 모든 데미지 -5' },
  '방탄조끼': { armor: 'vest', note: '총기류 데미지 -10' },
  '방탄헬멧': { armor: 'helmet', note: '매 턴 처음 받는 총기류 데미지 0' },
  '펜': { armor: 'pen', note: '칼류 데미지 ÷2' },
  '사슬갑옷': { armor: 'chain', note: '매 턴 처음 받는 칼류 데미지 0' },
};
const WEAPON_NAMES = Object.keys(WEAPONS); // 정확히 50개
function weaponLabel(name) {
  const w = WEAPONS[name];
  if (!w) return name;
  if (w.armor) return `${name}(방)`;
  if (w.mul) return `${name} ×${w.mul}`;
  if (w.add) return `${name} +${w.add}`;
  return name;
}

const AB = {
  tiger: { name: '호랑이', kind: '자동', desc: '매 턴 첫 번째 공격의 데미지가 2배가 됩니다.' },
  bear: { name: '곰', kind: '수동', uses: 3, desc: '게임에서 총 3번, 원하는 턴에 그 턴 동안 공격력 +10. 쓰기로 했다면 공격을 안 해도 횟수가 차감됩니다. (이동 단계에서 선택)' },
  fox: { name: '여우', kind: '자동', desc: '매 턴, 상대의 선제공격으로 받은 첫 번째 공격은 맞은 척만 합니다(데미지 0). 내가 먼저 공격한 뒤 받은 반격에는 적용되지 않습니다.' },
  cat: { name: '고양이', kind: '자동', desc: '체력이 0이 되면 체력 30으로 한 번 부활합니다. 전투 중 부활했다면 도망만 칠 수 있습니다.' },
  dog: { name: '개', kind: '수동', uses: 3, desc: '게임에서 총 3번, 밤에 냄새를 맡아 한 명의 능력을 알아냅니다.' },
  rabbit: { name: '토끼', kind: '자동', desc: '행동번호와 관계없이 언제나 선제행동권을 가집니다. (연장전 제외)' },
  sloth: { name: '나무늘보', kind: '수동', uses: 3, desc: '게임에서 총 3번, 이동 단계에서 다른 참가자들이 어디로 가는지 엿볼 수 있습니다.' },
  monkey: { name: '원숭이', kind: '수동', uses: 3, desc: '게임에서 총 3번, 밤에 독극물을 먹일 사람을 고릅니다. 다음 턴 시작 시 20 데미지(방어 무시).' },
  hyena: { name: '하이에나', kind: '자동', desc: '시체가 있는 장소에 가면 시체가 지녔던 무기를 모두 복제해 가집니다.' },
  lion: { name: '사자', kind: '수동', uses: 3, desc: '게임에서 총 3번, 밤에 원하는 상대와 장착 무기를 교환합니다.' },
  cheetah: { name: '치타', kind: '수동', uses: 1, desc: '게임에서 단 1번, 밤에 번호로 지목한 상대를 체력과 관계없이 죽입니다. (고양이는 첫 죽음이면 부활)' },
  deer: { name: '사슴', kind: '수동', uses: 5, desc: '게임에서 총 5번, 밤에 자신 포함 누군가를 10씩 치료합니다. 한 명에게 여러 번 연속 사용 가능.' },
  whale: { name: '고래', kind: '자동', desc: '체력 100으로 시작합니다.' },
  wolf: { name: '늑대', kind: '자동', desc: '스컹크·앵무새·고양이·개·토끼·나무늘보·원숭이·사슴에게 데미지 2배. 여우·고래·보아뱀·치타·사자·하이에나·곰·호랑이에게는 2배로 받습니다.' },
  boa: { name: '보아뱀', kind: '수동', uses: 3, desc: '게임에서 총 3번, 밤에 두 명의 다음 턴 위치를 원하는 대로 지정합니다. 동맹이 갈라지면 동맹은 끊어집니다.' },
  skunk: { name: '스컹크', kind: '수동', uses: 1, desc: '밤에 한 명을 지목해 40 데미지. 일반 공격으로 누군가를 죽이면 냄새가 다시 충전됩니다(최대 1회분).' },
  bat: { name: '박쥐', kind: '자동', desc: '박쥐매가 정한 세 턴 중 하나에서 죽으면 박쥐의 승리로 게임이 끝납니다. 그 턴에 간 장소에 아무도 없으면 누군가 있는 곳으로 옮겨집니다.' },
  parrot: { name: '앵무새', kind: '수동', uses: 2, desc: '게임에서 단 2번, 밤에 랜덤한 다른 동물의 능력을 베낍니다. 수동 능력은 그 밤에 바로, 자동 능력은 다음 턴에 적용됩니다.' },
  bathawk: { name: '박쥐매', kind: '자동', desc: '박쥐가 도망치기 좋은 턴 세 개를 정합니다(마지막 턴 제외, 연속 불가). 박쥐가 죽기 전에 두 명을 죽이면 박쥐매가 승리 조건을 달성합니다.' },
};
const AB_KEYS = Object.keys(AB);
const WOLF_PREY = ['skunk', 'parrot', 'cat', 'dog', 'rabbit', 'sloth', 'monkey', 'deer'];
const WOLF_PREDATOR = ['fox', 'whale', 'boa', 'cheetah', 'lion', 'hyena', 'bear', 'tiger'];
// 기본 맵 (3×3): A1 B1 C1 / A2 B2 C2 / A3 B3 C3
const DEFAULT_LOCATIONS = ['트랙/스타디움', '호수', '예배실', '여자기숙사', '과학실험실', '메인 홀', '남자기숙사', '매점', '분수'];
const MAX_PLAYERS = 19;

// ───────────────────────── 유틸 ─────────────────────────
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const token = () => crypto.randomBytes(16).toString('hex');
const now = () => Date.now();

let rooms = {};
const clients = {}; // code -> Set of {res, token}

function load() {
  try { rooms = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { rooms = {}; }
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { fs.writeFile(DATA_FILE, JSON.stringify(rooms), () => {}); }, 500);
}

// ───────────────────────── 방 / 플레이어 ─────────────────────────
function newRoom(locations, maxTurns, timers = { bag: 90, move: 90, enc: 40, night: 120 }) {
  let code;
  do { code = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[rnd(0, 31)]).join(''); } while (rooms[code]);
  const room = {
    code, createdAt: now(), ownerId: null, watchers: {}, watchChat: [],
    timers, deadline: null, deadlineKey: null,
    locations, maxTurns,
    phase: 'lobby', turn: 0,
    players: {}, nextNum: 1,
    bags: shuffle(WEAPON_NAMES), bagTaken: {},
    forbidden: [], arena: null,
    weaponTurn: rnd(2, Math.min(5, maxTurns)), weaponLoc: null, weaponItem: pick(WEAPON_NAMES), weaponClaimed: false,
    healTurn: rnd(2, Math.min(5, maxTurns)), healLoc: null,
    batTurns: [], batHawkKills: 0, batHawkDone: false,
    corpses: {}, // loc -> [{pid, weapons}]
    poisons: [], boaPlacements: [],
    encQueue: [], enc: null,
    pub: [], chat: [], ghostChat: [], allyChats: {}, hostLog: [],
    result: null,
  };
  rooms[code] = room;
  return room;
}

const P = (room, id) => room.players[id];
const byNum = (room, num) => Object.values(room.players).find((p) => p.num === Number(num));
const byToken = (room, t) => Object.values(room.players).find((p) => p.token === t);
const alivePlayers = (room) => Object.values(room.players).filter((p) => p.alive);
const tag = (p) => `${p.num}번 ${p.name}`;
const allowedLocs = (room) => room.locations.filter((l) => !room.forbidden.includes(l));
const isOvertime = (room) => room.turn > room.maxTurns;
const canEscape = (room, p) => allowedLocs(room).some((l) => l !== p.location);

function pubLog(room, text, kind = '') { room.pub.push({ turn: room.turn, text, kind, at: now() }); hostLog(room, text); }
function priv(room, p, text, kind = '') { p.log.push({ turn: room.turn, text, kind, at: now() }); }
function hostLog(room, text) { room.hostLog.push({ turn: room.turn, text, at: now() }); }

// 능력 보유 확인 (앵무새가 베낀 자동 능력 포함)
function has(room, p, key) {
  if (p.ability === key) return true;
  return !!(p.borrowed && p.borrowed.ability === key && p.borrowed.turn === room.turn);
}

// ───────────────────────── 동맹 ─────────────────────────
function allyOf(room, p) { return p.ally ? P(room, p.ally) : null; }
function makeAlliance(room, a, b) {
  a.ally = b.id; b.ally = a.id;
  const key = [a.id, b.id].sort().join(':');
  room.allyChats[key] = room.allyChats[key] || [];
  priv(room, a, `${tag(b)}와(과) 동맹을 맺었습니다. 다음 턴부터 같은 장소로 이동해야 합니다.`, 'ally');
  priv(room, b, `${tag(a)}와(과) 동맹을 맺었습니다. 다음 턴부터 같은 장소로 이동해야 합니다.`, 'ally');
  pubLog(room, `🤝 ${tag(a)}와(과) ${tag(b)}이(가) 동맹을 맺었다.`);
}
function breakAlliance(room, p, reason, notifyPartner = true) {
  const q = allyOf(room, p);
  if (!q) return;
  p.ally = null; q.ally = null;
  priv(room, p, `동맹이 해체되었습니다. (${reason})`, 'ally');
  if (notifyPartner) priv(room, q, `동맹이 해체되었습니다. (${reason})`, 'ally');
  hostLog(room, `동맹 해체: ${tag(p)} / ${tag(q)} - ${reason}`);
}

// ───────────────────────── 데미지 / 사망 ─────────────────────────
function weaponDamage(diff, wname, flags) {
  const w = WEAPONS[wname];
  if (!w || w.armor) return diff;
  if (w.mul) return diff * w.mul;
  if (w.add) return diff + w.add;
  if (w.special === 'cannon' && flags && !flags.cannonUsed) { flags.cannonUsed = true; return diff * 5; }
  return diff;
}

function applyArmor(room, def, att, dmg) {
  const name = def.armor; const a = name && WEAPONS[name] && WEAPONS[name].armor;
  if (!a) return { dmg, note: '' };
  const aw = WEAPONS[att.weapon] || {};
  if (a === 'angel' && dmg >= 40) return { dmg: 0, note: '천사의 보호가 공격을 흡수했다' };
  if (a === 'knee') return { dmg: Math.max(0, dmg - 5), note: '무릎보호대 -5' };
  if (a === 'vest' && aw.gun) return { dmg: Math.max(0, dmg - 10), note: '방탄조끼 -10' };
  if (a === 'helmet' && aw.gun && def.tf.helmetTurn !== room.turn) { def.tf.helmetTurn = room.turn; return { dmg: 0, note: '방탄헬멧이 첫 총탄을 막았다' }; }
  if (a === 'pen' && aw.knife) return { dmg: Math.floor(dmg / 2), note: '펜이 칼을 막아 데미지 ÷2' };
  if (a === 'chain' && aw.knife && def.tf.chainTurn !== room.turn) { def.tf.chainTurn = room.turn; return { dmg: 0, note: '사슬갑옷이 첫 칼날을 막았다' }; }
  return { dmg, note: '' };
}

// returns 'alive' | 'revived' | 'dead'
function applyDamage(room, victim, dmg, killer, cause) {
  if (!victim.alive) return 'dead';
  victim.hp -= dmg;
  if (victim.hp > 0) return 'alive';
  const borrowedCat = victim.borrowed && victim.borrowed.ability === 'cat' && victim.borrowed.turn === room.turn && !victim.borrowed.catUsed;
  if ((victim.ability === 'cat' && !victim.catUsed) || borrowedCat) {
    if (victim.ability === 'cat' && !victim.catUsed) victim.catUsed = true; else victim.borrowed.catUsed = true;
    victim.hp = 30;
    priv(room, victim, '💀 당신은 죽었습니다… 하지만 고양이의 아홉 목숨! 체력 30으로 부활했습니다.', 'danger');
    hostLog(room, `${tag(victim)} 고양이 부활 (체력 30)`);
    return 'revived';
  }
  killPlayer(room, victim, killer, cause);
  return 'dead';
}

function killPlayer(room, victim, killer, cause) {
  const wasAllyOfKiller = killer && victim.ally === killer.id;
  victim.alive = false; victim.hp = 0; victim.diedTurn = room.turn;
  const loc = victim.location || '알 수 없는 곳';
  room.corpses[loc] = room.corpses[loc] || [];
  room.corpses[loc].push({ pid: victim.id, weapons: victim.inventory.slice() });
  if (victim.ally) breakAlliance(room, victim, '동맹이 사망', true);
  pubLog(room, `💀 ${tag(victim)}이(가) 사망했다.`, 'death');
  priv(room, victim, `💀 당신은 사망했습니다. (${cause}) 이제 유령 채팅을 쓸 수 있습니다.`, 'danger');
  if (killer && killer.alive && cause !== '치타') {
    const got = victim.inventory.filter((w) => !killer.inventory.includes(w));
    killer.inventory.push(...got);
    if (got.length) priv(room, killer, `${tag(victim)}의 무기를 손에 넣었습니다: ${got.join(', ')} (장착은 밤에 직접 해야 합니다)`, 'item');
    killer.kills = (killer.kills || 0) + 1;
    if (killer.ability === 'skunk' && killer.uses.skunk === 0 && (cause === '전투' || cause === '배신')) {
      killer.uses.skunk = 1; priv(room, killer, '뿌듯함에 냄새가 다시 충전되었습니다! (스컹크 1회)', 'ability');
    }
    // 박쥐매 킬 카운트
    const bat = Object.values(room.players).find((p) => p.ability === 'bat');
    if (killer.ability === 'bathawk' && !room.batHawkDone && bat && (bat.alive || bat.id === victim.id)) {
      room.batHawkKills++;
      if (room.batHawkKills >= 2) { room.batHawkDone = true; priv(room, killer, '🦅 두 명을 처치했습니다. 박쥐매의 승리 조건을 달성했습니다! 박쥐는 더 이상 이길 수 없습니다.', 'ability'); hostLog(room, '박쥐매 승리 조건 달성'); }
    }
    // 앵무새가 보아뱀을 베낀 경우: 그 턴에 동맹을 죽이면 승리
    if (killer.borrowed && killer.borrowed.ability === 'boa' && killer.borrowed.turn === room.turn && wasAllyOfKiller) {
      return endGame(room, [killer.id], `앵무새(보아뱀 흉내)가 동맹을 배신해 죽였습니다. ${tag(killer)} 단독 승리!`);
    }
  }
  // 박쥐 승리 판정
  if (victim.ability === 'bat' && room.batTurns.includes(room.turn) && !room.batHawkDone) {
    return endGame(room, [victim.id], `박쥐가 ${room.turn}턴에 죽었습니다. 카메라를 챙겨 탈출한 ${tag(victim)}(박쥐)의 승리!`);
  }
  if (victim.borrowed && victim.borrowed.ability === 'bat' && victim.borrowed.turn === room.turn) {
    return endGame(room, [victim.id], `박쥐를 흉내 낸 앵무새가 죽으며 탈출했습니다. ${tag(victim)} 단독 승리!`);
  }
  if (victim.ability === 'bat') {
    const parrot = Object.values(room.players).find((p) => p.borrowed && p.borrowed.ability === 'bathawk' && p.borrowed.turn === room.turn);
    if (parrot) return endGame(room, [parrot.id], `박쥐매를 흉내 낸 앵무새가 예언한 턴에 박쥐가 죽었습니다. ${tag(parrot)} 단독 승리!`);
  }
  checkLastStanding(room);
}

function checkLastStanding(room) {
  if (room.phase === 'ended') return true;
  const alive = alivePlayers(room);
  if (alive.length <= 1) {
    endGame(room, alive.map((p) => p.id), alive.length ? `최후의 생존자 ${tag(alive[0])}의 승리!` : '모두가 쓰러졌습니다. 승자가 없습니다.');
    return true;
  }
  if (isOvertime(room)) return checkFinalAlliance(room);
  return false;
}

// 마지막 턴 이후: 동맹 2인만 남으면 둘 다 승리
function checkFinalAlliance(room) {
  const alive = alivePlayers(room);
  if (alive.length === 2 && alive[0].ally === alive[1].id) {
    endGame(room, alive.map((p) => p.id), `최후의 동맹 ${tag(alive[0])}, ${tag(alive[1])}의 승리!`);
    return true;
  }
  return false;
}

function endGame(room, winnerIds, reason) {
  if (room.phase === 'ended') return;
  room.phase = 'ended'; room.enc = null; room.encQueue = [];
  const hawk = Object.values(room.players).find((p) => p.ability === 'bathawk');
  const winners = winnerIds.slice();
  if (hawk && room.batHawkDone && !winners.includes(hawk.id) && !/단독/.test(reason) && !/박쥐가/.test(reason)) winners.push(hawk.id);
  room.result = { winners, reason };
  pubLog(room, `🏁 게임 종료 — ${reason}`, 'end');
  if (hawk && room.batHawkDone && winners.includes(hawk.id) && winnerIds.indexOf(hawk.id) < 0) pubLog(room, `🦅 ${tag(hawk)}(박쥐매)도 승리 조건을 달성해 함께 승리합니다.`, 'end');
}

// ───────────────────────── 게임 진행 ─────────────────────────
function assignAbilities(room) {
  const ps = Object.values(room.players).sort((a, b) => a.num - b.num);
  let chosen;
  for (let i = 0; i < 500; i++) {
    chosen = shuffle(AB_KEYS).slice(0, ps.length);
    if (chosen.includes('bat') === chosen.includes('bathawk')) break;
  }
  ps.forEach((p, i) => { p.ability = chosen[i] || pick(AB_KEYS); });
}

function startGame(room) {
  assignAbilities(room);
  for (const p of Object.values(room.players)) {
    p.maxHp = p.ability === 'whale' ? 100 : 60; p.hp = p.maxHp; p.alive = true;
    p.uses = {}; if (AB[p.ability].uses) p.uses[p.ability] = AB[p.ability].uses;
    priv(room, p, `당신의 능력은 【${AB[p.ability].name}】(${AB[p.ability].kind}) 입니다. ${AB[p.ability].desc}`, 'ability');
    priv(room, p, '1~50 중 마음에 드는 가방 번호를 고르세요.', 'info');
    if (p.ability === 'bathawk') priv(room, p, '박쥐가 탈출하기 좋은 턴 3개를 정해주세요. (마지막 턴 제외, 연속된 턴 불가)', 'ability');
  }
  room.phase = 'bag';
  pubLog(room, `게임이 시작되었습니다! 참가자 ${Object.keys(room.players).length}명. 각자 능력을 확인하고 가방을 고르세요.`, 'phase');
}

function validBatTurns(room, turns) {
  if (!Array.isArray(turns) || turns.length !== 3) return false;
  const t = turns.map(Number).sort((a, b) => a - b);
  if (new Set(t).size !== 3) return false;
  if (t.some((x) => !Number.isInteger(x) || x < 1 || x >= room.maxTurns)) return false;
  return t[1] - t[0] > 1 && t[2] - t[1] > 1;
}
function randomBatTurns(room) {
  for (;;) { const t = shuffle(Array.from({ length: room.maxTurns - 1 }, (_, i) => i + 1)).slice(0, 3); if (validBatTurns(room, t)) return t.sort((a, b) => a - b); }
}

function maybeFinishBag(room, force) {
  const ps = Object.values(room.players);
  const hawk = ps.find((p) => p.ability === 'bathawk');
  const ready = ps.every((p) => p.bag) && (!hawk || room.batTurns.length === 3);
  if (!ready && !force) return;
  for (const p of ps) if (!p.bag) {
    const free = Array.from({ length: 50 }, (_, i) => i + 1).filter((n) => !room.bagTaken[n]);
    giveBag(room, p, pick(free));
  }
  if (hawk && room.batTurns.length !== 3) { room.batTurns = randomBatTurns(room); priv(room, hawk, `시간이 다 되어 박쥐 턴이 자동으로 정해졌습니다: ${room.batTurns.join(', ')}턴`, 'ability'); }
  const bat = ps.find((p) => p.ability === 'bat');
  if (bat) priv(room, bat, `🦇 박쥐매가 정한 탈출 턴은 ${room.batTurns.join(', ')}턴입니다. 이 턴에 죽으면 당신의 승리!`, 'ability');
  startTurn(room);
}

function giveBag(room, p, n) {
  room.bagTaken[n] = p.id; p.bag = n;
  const item = room.bags[n - 1];
  p.inventory.push(item);
  if (WEAPONS[item].armor) p.armor = item; else p.weapon = item;
  priv(room, p, `${n}번 가방을 열었습니다. 안에는 【${weaponLabel(item)}】이(가) 들어 있습니다! ${WEAPONS[item].note || ''} (자동 장착됨)`, 'item');
}

function startTurn(room) {
  room.turn++;
  room.phase = 'move';
  for (const p of Object.values(room.players)) { p.move = null; p.night = null; p.fledTurn = null; }
  pubLog(room, `━━━━ ${isOvertime(room) ? `연장전 ${room.turn - room.maxTurns}라운드` : `${room.turn}턴`} 시작 ━━━━`, 'phase');
  // 독극물
  const poisons = room.poisons; room.poisons = [];
  for (const pid of poisons) {
    const p = P(room, pid); if (!p || !p.alive) continue;
    priv(room, p, '🧪 속이 뒤틀립니다… 독극물에 당했습니다! 체력 -20', 'danger');
    pubLog(room, `🧪 ${tag(p)}이(가) 무언가를 잘못 먹은 듯 괴로워한다.`);
    applyDamage(room, p, 20, null, '독극물');
    if (room.phase === 'ended') return;
  }
  if (room.phase === 'ended') return;
  // 금지구역
  if (isOvertime(room)) {
    if (!room.arena || room.forbidden.includes(room.arena)) {
      room.arena = pick(allowedLocs(room));
      room.forbidden = room.locations.filter((l) => l !== room.arena);
    }
    pubLog(room, `🔥 연장전 ${room.turn - room.maxTurns}라운드! 남은 모두가 【${room.arena}】에 모입니다. 선착순: 먼저 준비 완료를 누른 사람이 선제행동권을 가집니다. 숨기·도망·새 동맹은 할 수 없습니다.`, 'warn');
  } else if (room.turn >= 2) {
    // 마지막 턴에 정확히 한 곳만 남도록 고르게 배분
    const L = room.locations.length;
    const target = Math.min(L - 1, Math.round(((L - 1) * (room.turn - 1)) / (room.maxTurns - 1)));
    const added = [];
    while (room.forbidden.length < target) { const f = pick(allowedLocs(room)); room.forbidden.push(f); added.push(f); }
    if (added.length) pubLog(room, `⛔ 이번 턴부터 ${added.map((f) => `【${f}】`).join(', ')}은(는) 금지구역입니다.${allowedLocs(room).length === 1 ? ` 이제 갈 수 있는 곳은 【${allowedLocs(room)[0]}】 하나뿐입니다!` : ''}`, 'warn');
  }
  if (room.turn === room.weaponTurn) { room.weaponLoc = pick(allowedLocs(room)); hostLog(room, `무기 출현: ${room.weaponLoc}에 ${room.weaponItem}`); pubLog(room, '📦 어딘가에 무기 상자가 떨어졌다는 소문이 돈다. 가장 먼저 도착한 사람이 차지한다.'); }
  if (room.turn === room.healTurn) { room.healLoc = pick(allowedLocs(room)); hostLog(room, `회복 장소: ${room.healLoc}`); pubLog(room, '💧 어딘가에 치유의 샘이 솟았다는 소문이 돈다. 도착한 모두가 체력을 회복한다.'); }
  if (room.turn === room.maxTurns) pubLog(room, `${room.maxTurns}턴(정규 마지막 턴)입니다. 모두 마지막 남은 장소로 모입니다. 이번 턴부터 새 동맹은 맺을 수 없습니다. 이번 밤이 끝났을 때 동맹 2인만 남으면 동맹의 승리, 그 외에 2명 이상 남으면 한 명이 남을 때까지 선착순 연장전을 합니다.`, 'warn');
  // 보아뱀 지정이 금지구역이면 무효
  room.boaPlacements = room.boaPlacements.filter((b) => !room.forbidden.includes(b.loc));
}

function allMovesIn(room) { return alivePlayers(room).every((p) => p.move); }

function resolveMoves(room) {
  const alive = alivePlayers(room);
  for (const p of alive) if (!p.move) { // 미제출: 무작위
    p.move = { loc: pick(allowedLocs(room)), act: isOvertime(room) ? 0 : rnd(1, 50), at: now(), auto: true };
    priv(room, p, `제출하지 않아 무작위로 ${p.move.loc}(으)로 이동합니다.`, 'warn');
  }
  for (const p of alive) {
    p.location = p.move.loc;
    if (p.move.bear) { p.bearTurn = room.turn; }
  }
  // 보아뱀 배치
  for (const b of room.boaPlacements) {
    const p = P(room, b.pid); if (!p || !p.alive) continue;
    p.location = b.loc; priv(room, p, `🐍 알 수 없는 힘에 휘감겨… 정신을 차려보니 ${b.loc}에 와 있습니다.`, 'warn');
    hostLog(room, `보아뱀 배치: ${tag(p)} → ${b.loc}`);
  }
  room.boaPlacements = [];
  // 박쥐: 지정 턴에 혼자면 누군가 있는 곳으로
  for (const p of alive) {
    if ((p.ability === 'bat' && room.batTurns.includes(room.turn)) || (p.borrowed && p.borrowed.ability === 'bat' && p.borrowed.turn === room.turn)) {
      const others = alive.filter((q) => q.id !== p.id && q.location === p.location);
      if (!others.length) {
        const occupied = [...new Set(alive.filter((q) => q.id !== p.id).map((q) => q.location))];
        if (occupied.length) { p.location = pick(occupied); priv(room, p, `🦇 아무도 없어서 사람이 있는 ${p.location}(으)로 날아갔습니다.`, 'ability'); hostLog(room, `박쥐 이동: ${tag(p)} → ${p.location}`); }
      }
    }
  }
  // 동맹 위치 확인
  for (const p of alive) { const q = allyOf(room, p); if (q && q.alive && q.location !== p.location && p.id < q.id) breakAlliance(room, p, '서로 다른 장소로 이동함'); }
  // 도착 순서 처리
  const order = alive.slice().sort((a, b) => a.move.at - b.move.at);
  for (const p of order) {
    if (room.weaponLoc && p.location === room.weaponLoc && !room.weaponClaimed) {
      room.weaponClaimed = true; p.inventory.push(room.weaponItem);
      priv(room, p, `📦 무기 상자를 가장 먼저 발견했습니다! 【${weaponLabel(room.weaponItem)}】 획득 (밤에 장착 가능)`, 'item');
      pubLog(room, `📦 누군가 무기 상자를 차지했다.`);
    }
    if (room.healLoc && room.turn === room.healTurn && p.location === room.healLoc) {
      const before = p.hp; p.hp = Math.min(p.maxHp, p.hp + 10);
      priv(room, p, `💧 치유의 샘! 체력 ${before} → ${p.hp}`, 'heal');
    }
    if (has(room, p, 'hyena') && room.corpses[p.location]) {
      p.hyenaSeen = p.hyenaSeen || [];
      for (const c of room.corpses[p.location]) {
        const key = c.pid + '@' + p.location;
        if (p.hyenaSeen.includes(key)) continue; p.hyenaSeen.push(key);
        const got = c.weapons.filter((w) => !p.inventory.includes(w)); p.inventory.push(...got);
        if (got.length) priv(room, p, `🦴 시체를 뒤져 무기를 챙겼습니다: ${got.join(', ')}`, 'item');
      }
    }
  }
  // 장소 정보 개인 통지
  const byLoc = {};
  for (const p of alive) (byLoc[p.location] = byLoc[p.location] || []).push(p);
  for (const p of alive) {
    const others = byLoc[p.location].filter((q) => q.id !== p.id);
    priv(room, p, `📍 ${p.location}에 도착했습니다. ${others.length ? '이곳에는 ' + others.map(tag).join(', ') + '이(가) 있습니다.' : '주변에 아무도 없습니다.'}`, 'move');
  }
  // 조우 큐 생성
  room.encQueue = [];
  for (const loc of Object.keys(byLoc)) {
    const ps = byLoc[loc].sort((a, b) => (isOvertime(room) ? a.move.at - b.move.at : a.num - b.num));
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) room.encQueue.push({ a: ps[i].id, b: ps[j].id, loc });
  }
  pubLog(room, `모두 이동을 마쳤습니다. ${room.encQueue.length ? '여기저기서 발소리가 들린다…' : '조용한 턴이다.'}`, 'phase');
  room.phase = 'encounter';
  nextEncounter(room);
}

function initiative(room, a, b) {
  if (isOvertime(room)) return a.move.at <= b.move.at ? [a, b] : [b, a];
  const ra = has(room, a, 'rabbit'), rb = has(room, b, 'rabbit');
  if (ra && !rb) return [a, b];
  if (rb && !ra) return [b, a];
  const x = a.move.act, y = b.move.act;
  if (x === y) return a.move.at <= b.move.at ? [a, b] : [b, a];
  const d = Math.abs(x - y);
  if (d < 25) return x > y ? [a, b] : [b, a];
  return x < y ? [a, b] : [b, a];
}

function nextEncounter(room) {
  if (room.phase === 'ended') return;
  room.enc = null;
  while (room.encQueue.length) {
    const e = room.encQueue.shift();
    const a = P(room, e.a), b = P(room, e.b);
    if (!a.alive || !b.alive) continue;
    if (a.fledTurn === room.turn || b.fledTurn === room.turn) continue;
    if (a.location !== e.loc || b.location !== e.loc) continue;
    if (a.ally === b.id) continue;
    const [first, second] = initiative(room, a, b);
    room.enc = { loc: e.loc, a: a.id, b: b.id, first: first.id, second: second.id, stage: 'choose', actor: first.id, combat: null, startedAt: now() };
    pubLog(room, `👀 【${e.loc}】에서 ${tag(a)}와(과) ${tag(b)}이(가) 마주쳤다!`, 'enc');
    priv(room, first, `${tag(second)}와(과) 마주쳤습니다. 당신이 선제행동권을 가졌습니다!`, 'enc');
    priv(room, second, `${tag(first)}와(과) 마주쳤습니다. 상대가 선제행동권을 가졌습니다…`, 'enc');
    return;
  }
  // 모든 조우 끝 → 밤
  room.phase = 'night';
  pubLog(room, `🌙 ${isOvertime(room) ? `연장전 ${room.turn - room.maxTurns}라운드` : `${room.turn}턴`}의 밤이 찾아왔습니다. 능력 사용·비밀행동을 제출하세요.`, 'phase');
}

function endEncounter(room) { room.enc = null; nextEncounter(room); }

function encChoose(room, p, choice) {
  const e = room.enc; const other = P(room, e.second);
  if (choice === 'hide' && isOvertime(room)) throw new Error('연장전에서는 숨을 수 없습니다.');
  if (choice === 'hide') {
    pubLog(room, `${tag(p)}은(는) 몸을 숨겼다.`); priv(room, other, '상대가 몸을 숨겼습니다.', 'enc'); return endEncounter(room);
  }
  if (choice === 'propose') {
    if (room.turn >= room.maxTurns) throw new Error('마지막 턴과 연장전에서는 새로 동맹을 맺을 수 없습니다.');
    if (p.ally || other.ally) throw new Error('이미 동맹이 있는 사람은 동맹을 제안하거나 받을 수 없습니다.');
    e.stage = 'respond'; e.actor = other.id;
    pubLog(room, `${tag(p)}이(가) ${tag(other)}에게 동맹을 제안했다.`);
    priv(room, other, `${tag(p)}이(가) 동맹을 제안했습니다. 수락 / 거절 / 공격 중 고르세요.`, 'enc');
    return;
  }
  if (choice === 'attack') return startCombat(room, p, other);
  throw new Error('알 수 없는 선택');
}

function encRespond(room, p, choice) {
  const e = room.enc; const proposer = P(room, e.first);
  if (choice === 'accept') { makeAlliance(room, proposer, p); if (isOvertime(room) && checkFinalAlliance(room)) return; return endEncounter(room); }
  if (choice === 'reject' && isOvertime(room)) throw new Error('연장전에서는 거절할 수 없습니다. 수락하거나 공격하세요.');
  if (choice === 'reject') { pubLog(room, `${tag(p)}이(가) 동맹 제안을 거절했다.`); priv(room, proposer, '동맹 제안이 거절되었습니다.', 'enc'); return endEncounter(room); }
  if (choice === 'attack') return startCombat(room, p, proposer);
  throw new Error('알 수 없는 선택');
}

function startCombat(room, att, def) {
  const e = room.enc;
  e.stage = 'combat'; e.actor = att.id;
  e.combat = { attacker: att.id, defender: def.id, initiator: att.id, hits: 0, strikes: {}, flags: { [att.id]: {}, [def.id]: {} }, catFlee: {}, lastDiff: 0 };
  if (att.ally === def.id) breakAlliance(room, att, '동맹끼리 전투');
  pubLog(room, `⚔️ ${tag(att)}이(가) ${tag(def)}을(를) 공격한다!`, 'combat');
}

function feel(dmg) {
  if (dmg <= 0) return '공격이 빗나갔다.';
  if (dmg < 10) return '가벼운 상처를 입혔다.';
  if (dmg < 25) return '꽤 아픈 일격이 들어갔다!';
  if (dmg < 45) return '강력한 일격이 꽂혔다!!';
  return '치명적인 일격이 작렬했다!!!';
}

function strike(room, att, num) {
  const e = room.enc; const c = e.combat; const def = P(room, c.defender);
  const hostNum = rnd(1, 50); const diff = Math.abs(hostNum - num);
  const notes = [];
  let dmg = weaponDamage(diff, att.weapon, c.flags[att.id]);
  if (att.weapon && dmg !== diff) notes.push(`${att.weapon} 보정 → ${dmg}`);
  if (att.bearTurn === room.turn) { dmg += 10; notes.push('곰 +10'); }
  if (has(room, att, 'tiger') && att.tf.tigerTurn !== room.turn) { att.tf.tigerTurn = room.turn; dmg *= 2; notes.push('호랑이 ×2'); }
  if (has(room, att, 'wolf') && WOLF_PREY.includes(def.ability)) { dmg *= 2; notes.push('늑대 ×2'); }
  if (has(room, def, 'wolf') && WOLF_PREDATOR.includes(att.ability)) { dmg *= 2; notes.push('늑대 약점 ×2'); }
  const shown = dmg;
  let foxed = false;
  if (has(room, def, 'fox') && def.tf.foxTurn !== room.turn && c.initiator === att.id && c.hits === 0) { def.tf.foxTurn = room.turn; foxed = true; dmg = 0; }
  if (!foxed) { const ar = applyArmor(room, def, att, dmg); dmg = ar.dmg; if (ar.note) notes.push(ar.note); }
  c.hits++; c.strikes[att.id] = (c.strikes[att.id] || 0) + 1; c.lastDiff = diff;
  hostLog(room, `[전투] ${tag(att)}→${tag(def)} 전투숫자 ${num} / 판정 ${hostNum} / 차이 ${diff} / ${notes.join(', ')} / 최종 ${dmg}${foxed ? ' (여우: 맞은 척)' : ''}`);
  pubLog(room, `${tag(att)}의 공격! ${feel(shown)}`, 'combat');
  priv(room, att, `전투숫자 ${num} vs 판정 숫자 ${hostNum} (차이 ${diff}). ${feel(shown)}`, 'combat');
  if (foxed) priv(room, def, `🦊 ${tag(att)}의 공격을 맞은 척만 했습니다! 데미지 0 (현재 체력 ${def.hp})`, 'ability');
  const status = applyDamage(room, def, dmg, att, '전투');
  if (status === 'alive' && !foxed) priv(room, def, `${tag(att)}에게 공격당했습니다. 체력 -${dmg}${notes.length ? ' (' + notes.join(', ') + ')' : ''} → 남은 체력 ${def.hp}`, 'danger');
  if (room.phase === 'ended') return;
  if (status === 'dead') { pubLog(room, `전투 종료.`, 'combat'); return endEncounter(room); }
  if (status === 'revived' && canEscape(room, def)) c.catFlee[def.id] = true;
  // 전기충격기: 전투마다 첫 공격 후 한 번 더
  if (WEAPONS[att.weapon] && WEAPONS[att.weapon].special === 'stun' && !c.flags[att.id].stunUsed) {
    c.flags[att.id].stunUsed = true;
    pubLog(room, `⚡ ${tag(def)}이(가) 감전되어 잠시 기절했다!`, 'combat');
    e.stage = diff >= 30 && canEscape(room, att) ? 'fleeOption' : 'combat'; e.actor = att.id; e.stunAgain = true;
    priv(room, att, '⚡ 상대가 기절했습니다. 한 번 더 공격할 수 있습니다!', 'combat');
    return;
  }
  if (diff >= 30 && canEscape(room, att)) { e.stage = 'fleeOption'; e.actor = att.id; priv(room, att, '차이가 30 이상! 상대가 반격하기 전에 도망칠 수 있습니다.', 'combat'); return; }
  swapRoles(room);
}

function swapRoles(room) {
  const e = room.enc; const c = e.combat; e.stunAgain = false;
  [c.attacker, c.defender] = [c.defender, c.attacker];
  e.stage = 'combat'; e.actor = c.attacker;
}

function flee(room, p, loc) {
  if (!allowedLocs(room).includes(loc) || loc === p.location) throw new Error('도망칠 수 없는 장소입니다.');
  const e = room.enc; const other = P(room, e.combat.attacker === p.id ? e.combat.defender : e.combat.attacker);
  p.location = loc; p.fledTurn = room.turn;
  if (p.ally) breakAlliance(room, p, '전투에서 도망침');
  pubLog(room, `🏃 ${tag(p)}이(가) 전투에서 도망쳤다!`, 'combat');
  priv(room, p, `${loc}(으)로 도망쳤습니다.`, 'move');
  priv(room, other, '상대가 도망쳤습니다.', 'combat');
  endEncounter(room);
}

// ───────────────────────── 밤 ─────────────────────────
function allNightIn(room) { return alivePlayers(room).every((p) => p.night && p.night.done); }

function resolveNight(room) {
  const alive = alivePlayers(room).sort((a, b) => ((a.night && a.night.at) || 0) - ((b.night && b.night.at) || 0));
  const allyAtStart = {}; for (const p of alive) allyAtStart[p.id] = p.ally;
  const N = (p) => p.night || {};
  // 1. 사자: 무기 교환
  for (const p of alive) {
    const a = N(p).ability; if (!p.alive || !a || a.type !== 'lion') continue;
    const t = byNum(room, a.target); if (!t || !t.alive) { priv(room, p, '교환 대상이 없어 능력이 낭비되었습니다.'); continue; }
    swapWeapons(room, p, t); priv(room, p, `🦁 ${tag(t)}와(과) 무기를 바꿨습니다. 이제 【${p.weapon || '맨손'}】 장착.`, 'ability');
    priv(room, t, `무언가 이상하다… 손에 든 무기가 【${t.weapon || '맨손'}】(으)로 바뀌어 있다!`, 'warn');
  }
  // 2. 비밀행동: 무기 바꿔치기
  for (const p of alive) {
    const b = N(p).betray; if (!p.alive || !b || b.type !== 'swap') continue;
    const q = P(room, allyAtStart[p.id] || ''); if (!q || !q.alive) continue;
    swapWeapons(room, p, q); priv(room, p, `동맹의 무기를 몰래 바꿔쳤습니다. 이제 【${p.weapon || '맨손'}】 장착.`, 'betray');
    priv(room, q, `아침에 보니 무기가 【${q.weapon || '맨손'}】(으)로 바뀌어 있다…?`, 'warn');
  }
  // 3. 비밀행동: 동맹 공격
  for (const p of alive) {
    const b = N(p).betray; if (!p.alive || !b || b.type !== 'attack') continue;
    const q = P(room, allyAtStart[p.id] || ''); if (!q || !q.alive) continue;
    const hostNum = rnd(1, 50); const diff = Math.abs(hostNum - b.num);
    const v = weaponDamage(diff, p.weapon, {});
    const kill = v >= 31; const dmg = kill ? 9999 : v >= 11 ? 40 : 20;
    if (p.ally === q.id) breakAlliance(room, p, '배신', false);
    hostLog(room, `[배신] ${tag(p)}→${tag(q)} 숫자 ${b.num} / 판정 ${hostNum} / 보정값 ${v} → ${kill ? '즉사' : dmg}`);
    const st = applyDamage(room, q, dmg, p, '배신');
    if (room.phase === 'ended') return;
    const gain = st === 'dead' ? 30 : Math.floor((kill ? Math.min(dmg, 60) : dmg) / 2);
    p.maxHp += gain; p.hp += gain;
    priv(room, p, `🗡️ 동맹 ${tag(q)}을(를) 배신했습니다! (보정값 ${v}) ${st === 'dead' ? '죽였습니다.' : dmg + ' 데미지.'} 체력과 최대 체력 +${gain} → ${p.hp}/${p.maxHp}`, 'betray');
    if (st !== 'dead') priv(room, q, `🗡️ 자는 사이 동맹 ${tag(p)}에게 배신당했습니다! 체력 -${kill ? '치명상' : dmg} → 남은 체력 ${q.hp}. 동맹은 깨졌습니다.`, 'danger');
    else priv(room, q, `🗡️ 동맹 ${tag(p)}에게 배신당했습니다…`, 'danger');
  }
  // 4. 능력 (치타, 스컹크, 사슴, 개, 원숭이, 보아뱀) + 앵무새 흉내
  const actions = [];
  for (const p of alive) { if (N(p).ability) actions.push([p, N(p).ability]); if (N(p).borrowedAction) actions.push([p, N(p).borrowedAction]); }
  const orderTypes = ['cheetah', 'skunk', 'deer', 'dog', 'monkey', 'boa'];
  for (const type of orderTypes) for (const [p, a] of actions) {
    if (a.type !== type || (!p.alive && type !== 'dog')) continue;
    if (room.phase === 'ended') return;
    if (type === 'cheetah') {
      const t = byNum(room, a.target); if (!t || !t.alive) { priv(room, p, '목표가 이미 없었습니다.'); continue; }
      hostLog(room, `[치타] ${tag(p)} → ${tag(t)}`);
      priv(room, p, `🐆 어둠을 가르며 달려가 ${tag(t)}을(를) 습격했습니다.`, 'ability');
      const st = applyDamage(room, t, 9999, p, '치타');
      if (st === 'revived') priv(room, p, '분명 해치운 것 같았는데…', 'ability');
    } else if (type === 'skunk') {
      const t = byNum(room, a.target); if (!t || !t.alive) { priv(room, p, '목표가 이미 없었습니다.'); continue; }
      hostLog(room, `[스컹크] ${tag(p)} → ${tag(t)} 40`);
      priv(room, p, `🦨 ${tag(t)}에게 지독한 냄새를 뿜었습니다!`, 'ability');
      pubLog(room, '🦨 어디선가 1km 밖까지 퍼지는 지독한 냄새가 났다…');
      const st = applyDamage(room, t, 40, p, '스컹크');
      if (st === 'alive') priv(room, t, `🦨 숨이 막히는 지독한 냄새! 체력 -40 → 남은 체력 ${t.hp}`, 'danger');
    } else if (type === 'deer') {
      const t = byNum(room, a.target); if (!t || !t.alive) { priv(room, p, '치료 대상이 이미 없었습니다.'); continue; }
      const before = t.hp; t.hp = Math.min(t.maxHp, t.hp + 10 * a.count);
      priv(room, p, `🦌 ${tag(t)}을(를) ${a.count}번 치료했습니다.`, 'ability');
      if (t.id !== p.id) priv(room, t, `🦌 누군가 상처를 돌봐주었습니다. 체력 ${before} → ${t.hp}`, 'heal'); else priv(room, p, `체력 ${before} → ${t.hp}`, 'heal');
    } else if (type === 'dog') {
      const t = byNum(room, a.target); if (!t) continue;
      priv(room, p, `🐕 킁킁… ${tag(t)}에게서 【${AB[t.ability].name}】의 냄새가 납니다.`, 'ability');
    } else if (type === 'monkey') {
      const t = byNum(room, a.target); if (!t || !t.alive) continue;
      room.poisons.push(t.id); priv(room, p, `🐒 ${tag(t)}의 음식에 독극물을 탔습니다. 다음 턴 시작 시 20 데미지.`, 'ability'); hostLog(room, `[원숭이] ${tag(p)} → ${tag(t)} 독`);
    } else if (type === 'boa') {
      for (const pl of a.places) {
        const t = byNum(room, pl.num); if (!t || !t.alive) continue;
        room.boaPlacements = room.boaPlacements.filter((x) => x.pid !== t.id);
        room.boaPlacements.push({ pid: t.id, loc: pl.loc });
      }
      priv(room, p, `🐍 ${a.places.map((x) => `${x.num}번 → ${x.loc}`).join(', ')} 로 다음 턴 위치를 정했습니다.`, 'ability');
      hostLog(room, `[보아뱀] ${tag(p)}: ${a.places.map((x) => `${x.num}번→${x.loc}`).join(', ')}`);
    }
  }
  // 5. 몰래 동맹 해체
  for (const p of alive) {
    const b = N(p).betray; if (!p.alive || !b || b.type !== 'dissolve') continue;
    if (p.ally) breakAlliance(room, p, '한쪽이 몰래 동맹을 해체함');
  }
  if (room.phase === 'ended') return;
  if (checkLastStanding(room)) return;
  if (room.turn >= room.maxTurns && checkFinalAlliance(room)) return;
  startTurn(room);
}

function swapWeapons(room, p, q) {
  const pw = p.weapon, qw = q.weapon;
  if (pw) { p.inventory.splice(p.inventory.indexOf(pw), 1); q.inventory.push(pw); }
  if (qw) { q.inventory.splice(q.inventory.indexOf(qw), 1); p.inventory.push(qw); }
  p.weapon = qw || null; q.weapon = pw || null;
}

function parrotRoll(room, p) {
  const ab = pick(AB_KEYS.filter((k) => k !== 'parrot'));
  p.uses.parrot--;
  p.borrowed = { ability: ab, turn: room.turn + 1, rolledTurn: room.turn, manual: ['dog', 'monkey', 'lion', 'cheetah', 'deer', 'boa', 'skunk'].includes(ab) };
  const info = AB[ab];
  let extra = '';
  if (ab === 'whale') { p.maxHp += 40; p.hp += 40; extra = ' 몸이 거대해졌습니다! 체력 +40.'; }
  if (ab === 'bear') { p.bearTurn = room.turn + 1; extra = ' 다음 턴 동안 공격력 +10.'; }
  if (ab === 'sloth') { p.slothTurn = room.turn + 1; extra = ' 다음 턴 이동 단계에서 모두의 행선지를 엿볼 수 있습니다.'; }
  if (ab === 'bat') extra = ' 다음 턴에 죽으면 당신의 승리입니다!';
  if (ab === 'bathawk') extra = ' 다음 턴에 박쥐가 죽으면 당신의 단독 승리입니다!';
  if (ab === 'boa') extra = ' 다음 턴에 동맹이었던 동물을 죽이면 승리합니다.';
  if (p.borrowed.manual) extra += ' 지금 이 밤에 한 번 사용할 수 있습니다.';
  else if (!['whale', 'bear', 'sloth', 'bat', 'bathawk'].includes(ab)) extra += ' 다음 턴에 자동으로 적용됩니다.';
  priv(room, p, `🦜 【${info.name}】의 능력을 흉내 냈습니다!${extra}`, 'ability');
  hostLog(room, `[앵무새] ${tag(p)} → ${info.name}`);
}

// ───────────────────────── 액션 처리 ─────────────────────────
function validNightAbility(room, p, a, borrowed) {
  if (!a) return null;
  const key = borrowed ? p.borrowed && p.borrowed.ability : p.ability;
  if (a.type !== key) throw new Error('사용할 수 없는 능력입니다.');
  if (!borrowed && !(p.uses[key] > 0)) throw new Error('남은 사용 횟수가 없습니다.');
  const needsTarget = ['dog', 'monkey', 'lion', 'cheetah', 'deer', 'skunk'];
  if (needsTarget.includes(key)) {
    const t = byNum(room, a.target); if (!t) throw new Error('대상 번호가 올바르지 않습니다.');
    if (key !== 'dog' && !t.alive) throw new Error('이미 죽은 대상입니다.');
    if (key !== 'deer' && t.id === p.id) throw new Error('자기 자신은 지목할 수 없습니다.');
    const out = { type: key, target: t.num };
    if (key === 'deer') { const max = borrowed ? 1 : p.uses.deer; out.count = Math.max(1, Math.min(max, Number(a.count) || 1)); }
    return out;
  }
  if (key === 'boa') {
    const places = (a.places || []).filter((x) => x && x.num && x.loc).slice(0, 2);
    if (!places.length) throw new Error('위치를 지정할 대상을 골라주세요.');
    for (const x of places) { const t = byNum(room, x.num); if (!t || !t.alive) throw new Error('대상 번호가 올바르지 않습니다.'); if (!allowedLocs(room).includes(x.loc)) throw new Error('갈 수 없는 장소입니다.'); }
    return { type: 'boa', places: places.map((x) => ({ num: Number(x.num), loc: x.loc })) };
  }
  throw new Error('밤에 쓰는 능력이 아닙니다.');
}

// 시간 초과 시 자동 진행
function forceStep(room) {
  if (room.phase === 'bag') return maybeFinishBag(room, true);
  if (room.phase === 'move') return resolveMoves(room);
  if (room.phase === 'night') { for (const q of alivePlayers(room)) if (!q.night || !q.night.done) { q.night = { done: true, at: now() }; priv(room, q, '시간이 다 되어 밤 행동 없이 넘어갔습니다.', 'warn'); } return resolveNight(room); }
  if (room.phase === 'encounter' && room.enc) return autoEncounter(room);
}

function handleAction(room, actor, watcher, body) {
  const t = body.type;
  const p = actor;
  // ── 관전자: 관전 채팅만
  if (watcher) {
    if (t !== 'chat') throw new Error('관전자는 게임에 관여할 수 없습니다.');
    const text = String(body.text || '').slice(0, 300).trim(); if (!text) return;
    room.watchChat.push({ from: 0, name: watcher.name, text, at: now(), turn: room.turn }); return;
  }
  // ── 방장 (대기실)
  if (t === 'start' || t === 'kick') {
    if (p.id !== room.ownerId) throw new Error('방장만 할 수 있습니다.');
    if (room.phase !== 'lobby') throw new Error('이미 시작했습니다.');
    if (t === 'start') { if (Object.keys(room.players).length < 2) throw new Error('최소 2명이 필요합니다.'); return startGame(room); }
    const q = byNum(room, body.num); if (!q || q.id === p.id) throw new Error('내보낼 수 없습니다.');
    delete room.players[q.id]; pubLog(room, `${tag(q)}이(가) 방에서 나갔습니다.`); return;
  }
  // ── 참가자
  if (t === 'chat') return chat(room, p, body);
  if (room.phase === 'bag') {
    if (t === 'bag') {
      if (p.bag) throw new Error('이미 가방을 골랐습니다.');
      const n = Number(body.n); if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error('1~50 사이 숫자');
      if (room.bagTaken[n]) throw new Error('이미 누군가 가져간 가방입니다. 다른 번호를 고르세요.');
      giveBag(room, p, n); return maybeFinishBag(room);
    }
    if (t === 'batturns') {
      if (p.ability !== 'bathawk') throw new Error('박쥐매만 할 수 있습니다.');
      if (!validBatTurns(room, body.turns)) throw new Error(`1~${room.maxTurns - 1}턴 중 서로 붙어있지 않은 3개를 고르세요.`);
      room.batTurns = body.turns.map(Number).sort((a, b) => a - b);
      priv(room, p, `박쥐 탈출 턴을 ${room.batTurns.join(', ')}턴으로 정했습니다.`, 'ability'); return maybeFinishBag(room);
    }
  }
  if (!p.alive) throw new Error('유령은 행동할 수 없습니다. 👻');
  if (room.phase === 'move') {
    if (t === 'sloth') {
      if (p.slothTurn === room.turn) return;
      if (p.ability !== 'sloth') throw new Error('나무늘보만 쓸 수 있습니다.');
      if (!(p.uses.sloth > 0)) throw new Error('남은 횟수가 없습니다.');
      p.uses.sloth--; p.slothTurn = room.turn; priv(room, p, '🦥 나무 위에서 모두를 내려다봅니다. (제출되는 대로 행선지가 보입니다)', 'ability'); return;
    }
    if (t === 'move') {
      const ot = isOvertime(room);
      const loc = ot ? room.arena : body.loc; const act = ot ? 0 : Number(body.act);
      if (!allowedLocs(room).includes(loc)) throw new Error('갈 수 없는 장소입니다.');
      if (!ot && (!Number.isInteger(act) || act < 1 || act > 50)) throw new Error('행동번호는 1~50');
      let bear = !!(p.move && p.move.bear);
      if (!bear && body.bear && p.ability === 'bear') { if (!(p.uses.bear > 0)) throw new Error('곰 능력 횟수가 없습니다.'); p.uses.bear--; bear = true; priv(room, p, `🐻 이번 턴 공격력 +10! (남은 횟수 ${p.uses.bear})`, 'ability'); }
      p.move = { loc, act, bear, at: p.move ? p.move.at : now() };
      if (allMovesIn(room)) resolveMoves(room);
      return;
    }
  }
  if (room.phase === 'encounter' && room.enc) {
    const e = room.enc;
    if (e.actor !== p.id) throw new Error('지금은 당신 차례가 아닙니다.');
    if (t === 'choose' && e.stage === 'choose') return encChoose(room, p, body.choice);
    if (t === 'respond' && e.stage === 'respond') return encRespond(room, p, body.choice);
    if (t === 'strike' && e.stage === 'combat') {
      const c = e.combat;
      if (body.flee) { if (c.strikes[p.id] === undefined && c.initiator === p.id) throw new Error('첫 공격은 해야 합니다.'); return flee(room, p, body.flee); }
      if (c.catFlee[p.id]) throw new Error('지금은 도망만 칠 수 있습니다.');
      const n = Number(body.num); if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error('전투숫자는 1~50');
      return strike(room, p, n);
    }
    if (t === 'after' && e.stage === 'fleeOption') {
      if (body.flee) return flee(room, p, body.flee);
      if (e.stunAgain) { e.stage = 'combat'; e.stunAgain = false; return; }
      return swapRoles(room);
    }
    throw new Error('지금 할 수 없는 행동입니다.');
  }
  if (room.phase === 'night') {
    if (t === 'equip') {
      const item = body.item;
      if (item === '') { if (body.slot === 'armor') p.armor = null; else p.weapon = null; return; }
      if (!p.inventory.includes(item)) throw new Error('가지고 있지 않은 물건입니다.');
      if (WEAPONS[item].armor) p.armor = item; else p.weapon = item;
      priv(room, p, `【${item}】을(를) 장착했습니다.`, 'item'); return;
    }
    if (t === 'parrot') {
      if (p.ability !== 'parrot') throw new Error('앵무새만 쓸 수 있습니다.');
      if (!(p.uses.parrot > 0)) throw new Error('남은 횟수가 없습니다.');
      if (p.borrowed && p.borrowed.rolledTurn === room.turn) throw new Error('이번 밤에는 이미 흉내 냈습니다.');
      if (p.night && p.night.done) throw new Error('이미 밤 행동을 제출했습니다.');
      return parrotRoll(room, p);
    }
    if (t === 'night') {
      const night = { done: true, at: now() };
      const b = body.betray;
      if (b && b.type) {
        if (!p.ally) throw new Error('동맹이 없어서 배신할 수 없습니다.');
        if (b.type === 'attack') { const n = Number(b.num); if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error('전투숫자는 1~50'); night.betray = { type: 'attack', num: n }; }
        else if (b.type === 'swap' || b.type === 'dissolve') night.betray = { type: b.type };
      }
      // 재제출이면 이전에 쓴 횟수를 먼저 돌려줌
      const refund = () => { if (p.night && p.night.ability) p.uses[p.night.ability.type] += p.night.ability.type === 'deer' ? p.night.ability.count : 1; };
      if (body.ability && body.ability.type) {
        refund(); const prev = p.night; if (p.night) p.night = { ...p.night, ability: null };
        try { night.ability = validNightAbility(room, p, body.ability, false); }
        catch (err) { if (prev && prev.ability) p.uses[prev.ability.type] -= prev.ability.type === 'deer' ? prev.ability.count : 1; p.night = prev; throw err; }
        p.uses[night.ability.type] -= night.ability.type === 'deer' ? night.ability.count : 1;
      } else refund();
      if (body.borrowed && body.borrowed.type) {
        if (!p.borrowed || p.borrowed.rolledTurn !== room.turn || !p.borrowed.manual) throw new Error('흉내 낸 능력이 없습니다.');
        night.borrowedAction = validNightAbility(room, p, body.borrowed, true);
      }
      p.night = night;
      priv(room, p, '밤 행동을 제출했습니다. (모두 제출하면 밤이 지나갑니다. 그 전까지는 다시 제출해 고칠 수 있어요)', 'info');
      if (allNightIn(room)) resolveNight(room);
      return;
    }
  }
  throw new Error('지금은 할 수 없는 행동입니다.');
}

function autoEncounter(room) {
  const e = room.enc; const p = P(room, e.actor);
  hostLog(room, `[시간 초과] ${tag(p)}의 결정을 자동 처리`);
  priv(room, p, '시간이 다 되어 자동으로 처리되었습니다.', 'warn');
  if (e.stage === 'choose') return encChoose(room, p, isOvertime(room) ? 'attack' : 'hide');
  if (e.stage === 'respond') return encRespond(room, p, isOvertime(room) ? 'attack' : 'reject');
  if (e.stage === 'fleeOption') { if (e.stunAgain) { e.stage = 'combat'; e.stunAgain = false; return; } return swapRoles(room); }
  if (e.stage === 'combat') {
    if (e.combat.catFlee[p.id]) return flee(room, p, pick(allowedLocs(room).filter((l) => l !== p.location)));
    return strike(room, p, rnd(1, 50));
  }
}

function chat(room, p, body) {
  const text = String(body.text || '').slice(0, 300).trim(); if (!text) return;
  const ch = body.channel;
  const msg = { from: p.num, name: p.name, text, at: now(), turn: room.turn };
  if (ch === 'public') { if (room.phase !== 'lobby' && room.phase !== 'ended' && !p.alive) throw new Error('유령은 공개 채팅을 할 수 없습니다. 👻'); room.chat.push(msg); return; }
  if (ch === 'ghost') { if (p.alive && room.phase !== 'ended') throw new Error('살아있는 사람은 유령 채팅을 쓸 수 없습니다.'); room.ghostChat.push(msg); return; }
  if (ch === 'ally') { if (!p.ally) throw new Error('동맹이 없습니다.'); room.allyChats[[p.id, p.ally].sort().join(':')].push(msg); return; }
  throw new Error('채널 오류');
}

// ───────────────────────── 화면용 상태 ─────────────────────────
function viewFor(room, tok) {
  const watcher = room.watchers[tok];
  const omni = !!watcher; // 관전자 = 모든 정보를 보는 사람
  const me = omni ? null : byToken(room, tok);
  const ended = room.phase === 'ended';
  const players = Object.values(room.players).sort((a, b) => a.num - b.num).map((p) => {
    const o = { num: p.num, name: p.name, alive: p.alive !== false, ready: false };
    if (room.phase === 'bag') o.ready = !!p.bag;
    if (room.phase === 'move') o.ready = !!p.move;
    if (room.phase === 'night') o.ready = !!(p.night && p.night.done);
    if (omni || ended) Object.assign(o, fullPlayer(room, p));
    return o;
  });
  const v = {
    code: room.code, phase: room.phase, turn: room.turn, maxTurns: room.maxTurns, overtime: isOvertime(room), arena: room.arena || null,
    locations: room.locations, forbidden: room.forbidden, players,
    pub: room.pub.slice(-300), chat: room.chat.slice(-200),
    result: room.result ? { reason: room.result.reason, winners: room.result.winners.map((id) => P(room, id).num) } : null,
    abilities: AB, weapons: WEAPONS, isWatcher: omni, watcherName: watcher ? watcher.name : null,
    owner: room.ownerId && P(room, room.ownerId) ? P(room, room.ownerId).num : null,
    deadline: room.deadline, serverNow: now(), timers: room.timers,
    watchers: Object.values(room.watchers).map((w) => w.name), watchChat: omni || ended ? room.watchChat.slice(-200) : undefined,
  };
  if (room.enc) {
    const e = room.enc;
    v.enc = { loc: e.loc, a: P(room, e.a).num, b: P(room, e.b).num, stage: e.stage, actor: P(room, e.actor).num, queue: room.encQueue.length };
  }
  if (omni) {
    v.hostLog = room.hostLog.slice(-400); v.ghostChat = room.ghostChat.slice(-200);
    v.secret = { batTurns: room.batTurns, weaponTurn: room.weaponTurn, weaponLoc: room.weaponLoc, weaponItem: room.weaponItem, healTurn: room.healTurn, healLoc: room.healLoc, batHawkKills: room.batHawkKills, poisons: room.poisons.map((id) => P(room, id).num), boa: room.boaPlacements.map((b) => ({ num: P(room, b.pid).num, loc: b.loc })) };
    v.allyChats = Object.entries(room.allyChats).map(([k, msgs]) => ({ pair: k.split(':').map((id) => (P(room, id) || {}).num), msgs: msgs.slice(-50) }));
    v.bagTaken = Object.keys(room.bagTaken).map(Number);
  }
  if (ended) { v.bags = room.bags.map((w, i) => ({ n: i + 1, w: weaponLabel(w), by: room.bagTaken[i + 1] ? P(room, room.bagTaken[i + 1]).num : null })); v.secret = v.secret || { batTurns: room.batTurns }; }
  if (me) {
    v.me = { num: me.num, name: me.name, ...fullPlayer(room, me), log: me.log.slice(-300), move: me.move, night: me.night, slothActive: me.slothTurn === room.turn, bearActive: me.bearTurn === room.turn };
    v.me.fleeLocs = allowedLocs(room).filter((l) => l !== me.location);
    if (me.ally) { const q = P(room, me.ally); v.me.allyInfo = { num: q.num, name: q.name, move: q.move ? { loc: q.move.loc } : null }; v.allyChat = room.allyChats[[me.id, me.ally].sort().join(':')] || []; }
    if (!me.alive || ended) v.ghostChat = room.ghostChat.slice(-200);
    if (room.phase === 'move' && me.slothTurn === room.turn) v.me.peek = alivePlayers(room).filter((q) => q.id !== me.id && q.move).map((q) => ({ num: q.num, name: q.name, loc: q.move.loc }));
    if (me.ability === 'bathawk' || me.ability === 'bat') v.me.batTurns = room.batTurns;
    if (room.enc && room.enc.combat && (room.enc.a === me.id || room.enc.b === me.id)) {
      const c = room.enc.combat; v.enc.combat = { attacker: P(room, c.attacker).num, mustFlee: !!c.catFlee[me.id], canFlee: !(c.initiator === me.id && c.strikes[me.id] === undefined), stunAgain: !!room.enc.stunAgain };
    }
    if (room.enc && (room.enc.a === me.id || room.enc.b === me.id)) {
      const opp = P(room, room.enc.a === me.id ? room.enc.b : room.enc.a);
      v.enc.canPropose = !me.ally && !opp.ally && room.turn < room.maxTurns;
    }
    v.bagTaken = room.phase === 'bag' ? Object.keys(room.bagTaken).map(Number) : undefined;
  }
  return v;
}

function fullPlayer(room, p) {
  return {
    alive: p.alive !== false, ability: p.ability, abilityName: p.ability ? AB[p.ability].name : null, hp: p.hp, maxHp: p.maxHp,
    weapon: p.weapon, armor: p.armor, inventory: p.inventory, uses: p.uses, location: p.location,
    ally: p.ally ? P(room, p.ally).num : null, bag: p.bag, kills: p.kills || 0, catUsed: !!p.catUsed,
    borrowed: p.borrowed ? { ability: p.borrowed.ability, name: AB[p.borrowed.ability].name, turn: p.borrowed.turn, rolledTurn: p.borrowed.rolledTurn, manual: p.borrowed.manual } : null,
    moveSel: p.move ? { loc: p.move.loc, act: p.move.act, bear: p.move.bear } : null,
    nightSel: p.night || null,
  };
}

// ───────────────────────── 마감 시간 ─────────────────────────
function stateKey(room) {
  const e = room.enc;
  return [room.phase, room.turn, e ? `${e.a}-${e.b}-${e.stage}-${e.actor}-${e.combat ? e.combat.hits : 0}-${e.stunAgain ? 1 : 0}` : ''].join('|');
}
function refreshDeadline(room) {
  const key = stateKey(room);
  if (key === room.deadlineKey) return;
  room.deadlineKey = key;
  const T = room.timers || {};
  const sec = { bag: T.bag, move: T.move, encounter: T.enc, night: T.night }[room.phase] || 0;
  room.deadline = sec && room.phase !== 'ended' ? now() + sec * 1000 : null;
}

function broadcast(room) {
  refreshDeadline(room);
  save();
  const set = clients[room.code]; if (!set) return;
  for (const c of set) {
    if (!room.watchers[c.token] && !byToken(room, c.token)) { c.res.write(`event: kicked\ndata: {}\n\n`); continue; }
    c.res.write(`data: ${JSON.stringify(viewFor(room, c.token))}\n\n`);
  }
}

// 나가기: 관전자는 바로 빠지고, 대기실의 참가자는 명단에서 빠짐(방장이면 다음 사람에게 넘김).
// 게임이 시작된 뒤의 참가자는 화면만 나가고 자리는 남음(같은 브라우저로 다시 접속 가능).
function leaveRoom(room, tok, p) {
  if (room.watchers[tok]) { delete room.watchers[tok]; return; }
  if (!p || room.phase !== 'lobby') return;
  delete room.players[p.id];
  pubLog(room, `${tag(p)}이(가) 방에서 나갔습니다.`);
  if (room.ownerId === p.id) {
    const next = Object.values(room.players).sort((a, b) => a.num - b.num)[0];
    room.ownerId = next ? next.id : null;
    if (next) pubLog(room, `${tag(next)}이(가) 새 방장이 되었습니다.`);
  }
}

function addPlayer(room, name) {
  const id = token().slice(0, 10);
  const p = { id, token: token(), num: room.nextNum++, name, alive: true, hp: 60, maxHp: 60, inventory: [], weapon: null, armor: null, uses: {}, log: [], tf: {}, ally: null, location: null, move: null, night: null };
  room.players[id] = p;
  if (!room.ownerId || !room.players[room.ownerId]) room.ownerId = id; // 방장이 없는 대기실이면 새로 온 사람이 방장
  priv(room, p, `[${p.num}번] ${name}(으)로 참가했습니다. 방장이 게임을 시작할 때까지 기다려주세요.`, 'info');
  pubLog(room, `${tag(p)}이(가) 입장했습니다.`);
  return p;
}

// 시간 초과 자동 진행
setInterval(() => {
  for (const room of Object.values(rooms)) {
    if (!room.deadline || room.deadline > now() || room.phase === 'lobby' || room.phase === 'ended') continue;
    room.deadlineKey = null;
    try { forceStep(room); } catch (err) { console.error('자동 진행 오류', room.code, err); room.deadline = now() + 5000; continue; }
    broadcast(room);
  }
}, 1000).unref();

// ───────────────────────── HTTP ─────────────────────────
function readBody(req) {
  return new Promise((resolve) => { let d = ''; req.on('data', (c) => { d += c; if (d.length > 1e5) req.destroy(); }); req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); } }); });
}
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'POST' && url.pathname === '/api/create') {
      const b = await readBody(req);
      let locs = Array.isArray(b.locations) ? b.locations.map((s) => String(s).trim().slice(0, 20)).filter(Boolean) : DEFAULT_LOCATIONS;
      locs = [...new Set(locs)]; if (locs.length < 3) locs = DEFAULT_LOCATIONS;
      const maxTurns = Math.max(4, Math.min(15, Number(b.maxTurns) || 9));
      if (locs.length < maxTurns) return json(res, 400, { error: `장소는 최대 턴 수(${maxTurns}) 이상이어야 마지막 턴에 한 곳만 남길 수 있습니다.` });
      const name = String(b.name || '').trim().slice(0, 12); if (!name) return json(res, 400, { error: '닉네임을 적어주세요.' });
      const sec = (x, d) => Math.max(15, Math.min(600, Math.round(Number(x)) || d));
      const T = b.timers || {};
      const room = newRoom(locs, maxTurns, { bag: sec(T.bag, 90), move: sec(T.move, 90), enc: sec(T.enc, 40), night: sec(T.night, 120) });
      hostLog(room, '방이 만들어졌습니다.');
      const p = addPlayer(room, name); room.ownerId = p.id;
      priv(room, p, '당신이 방장입니다. 사람이 모이면 게임 시작을 누르세요.', 'info');
      save();
      return json(res, 200, { code: room.code, token: p.token });
    }
    if (req.method === 'POST' && url.pathname === '/api/watch') {
      const b = await readBody(req);
      const room = rooms[String(b.code || '').toUpperCase()]; if (!room) return json(res, 404, { error: '방을 찾을 수 없습니다.' });
      const name = String(b.name || '').trim().slice(0, 12) || '관전자';
      const tk = token(); room.watchers[tk] = { name, at: now() };
      broadcast(room);
      return json(res, 200, { token: tk });
    }
    if (req.method === 'POST' && url.pathname === '/api/join') {
      const b = await readBody(req);
      const room = rooms[String(b.code || '').toUpperCase()]; if (!room) return json(res, 404, { error: '방을 찾을 수 없습니다.' });
      if (room.phase !== 'lobby') return json(res, 400, { error: '이미 게임이 시작된 방입니다. 관전하기로 들어올 수 있어요.' });
      const name = String(b.name || '').trim().slice(0, 12); if (!name) return json(res, 400, { error: '닉네임을 적어주세요.' });
      if (Object.keys(room.players).length >= MAX_PLAYERS) return json(res, 400, { error: `최대 ${MAX_PLAYERS}명까지 참가할 수 있습니다.` });
      if (Object.values(room.players).some((p) => p.name === name)) return json(res, 400, { error: '이미 있는 닉네임입니다.' });
      const p = addPlayer(room, name);
      broadcast(room);
      return json(res, 200, { token: p.token, num: p.num });
    }
    if (req.method === 'POST' && url.pathname === '/api/action') {
      const b = await readBody(req);
      const room = rooms[String(b.code || '').toUpperCase()]; if (!room) return json(res, 404, { error: '방을 찾을 수 없습니다.' });
      const watcher = room.watchers[b.token]; const p = watcher ? null : byToken(room, b.token);
      if (!watcher && !p) return json(res, 403, { error: '참가자 정보가 없습니다.' });
      if (b.type === 'leave') { leaveRoom(room, b.token, p); broadcast(room); return json(res, 200, { ok: true }); }
      if (room.phase === 'ended' && b.type !== 'chat') return json(res, 400, { error: '게임이 끝났습니다.' });
      try { handleAction(room, p, watcher, b); } catch (err) { return json(res, 400, { error: err.message }); }
      broadcast(room);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && url.pathname === '/api/stream') {
      const room = rooms[String(url.searchParams.get('code') || '').toUpperCase()];
      const tok = url.searchParams.get('token');
      if (!room || (!room.watchers[tok] && !byToken(room, tok))) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      const c = { res, token: tok };
      (clients[room.code] = clients[room.code] || new Set()).add(c);
      res.write(`data: ${JSON.stringify(viewFor(room, tok))}\n\n`);
      const ping = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => { clearInterval(ping); clients[room.code].delete(c); });
      return;
    }
    // 정적 파일
    let f = url.pathname === '/' ? '/index.html' : url.pathname;
    f = path.normalize(f).replace(/^([/\\])+/, '');
    const full = path.join(PUBLIC_DIR, f);
    if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
    fs.readFile(full, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(full)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type }); res.end(data);
    });
  } catch (err) {
    console.error(err); json(res, 500, { error: '서버 오류: ' + err.message });
  }
});

load();
// 오래된 방 정리 (3일)
setInterval(() => { const cut = now() - 3 * 864e5; for (const k of Object.keys(rooms)) if (rooms[k].createdAt < cut) delete rooms[k]; save(); }, 3600e3).unref();
if (require.main === module) server.listen(PORT, () => console.log(`동물 배틀로얄 서버 실행 중 → http://localhost:${PORT}`));
module.exports = { server, rooms, handleAction, newRoom, forceStep, addPlayer, viewFor };
