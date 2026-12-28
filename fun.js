// Забег: усиления после побед, растущая сложность, опыт и звания
const BASE = {dmg:1, armor:1, reload:1, heal:0, cash:1, stage:0};
export const run = {...BASE};
export const neutral = BASE;
export const resetRun = () => { Object.assign(run, BASE); document.getElementById('perks')?.remove(); };
const PERKS = [
  ['💥 Крупный калибр', 'урон +25%', () => run.dmg *= 1.25],
  ['🛡 Бронежилет', 'получаемый урон -20%', () => run.armor *= .8],
  ['⚡ Быстрые руки', 'перезарядка быстрее на 25%', () => run.reload *= .75],
  ['🩸 Вампир', '+15 здоровья за убийство', () => run.heal += 15],
  ['💰 Наёмник', '+50% денег за убийство', () => run.cash += .5]
];
const RANKS = [[0,'Новобранец'],[200,'Боец'],[600,'Сержант'],[1500,'Ветеран'],[3500,'Капитан'],[8000,'Легенда']];
export function addXp(n, toast){
  let xp = 0; try { xp = Number(localStorage.getItem('ls-xp')) || 0; } catch {}
  const rank = v => RANKS.filter(r => v >= r[0]).pop()[1];
  if (rank(xp + n) !== rank(xp)) setTimeout(() => toast('🎖 Новое звание: ' + rank(xp + n)), 1800);
  try { localStorage.setItem('ls-xp', xp + n); } catch {}
}
export function stageWon(vr, toast){
  run.stage++;
  const pick = [...PERKS].sort(() => Math.random() - .5).slice(0, 3);
  const take = p => { p[2](); document.getElementById('perks')?.remove(); toast(p[0] + ': ' + p[1]); };
  if (vr) return take(pick[0]); // в шлеме HTML не виден: выдаём случайное
  document.exitPointerLock?.();
  document.getElementById('perks')?.remove();
  const box = document.body.appendChild(document.createElement('div')); box.id = 'perks';
  box.style.cssText = 'position:fixed;inset:0;z-index:7000;display:grid;place-content:center;gap:10px;padding:16px;background:#000b;font:16px sans-serif';
  for (const e of ['pointerdown','mousedown','click','touchstart']) box.addEventListener(e, ev => ev.stopPropagation());
  box.append('Этап ' + run.stage + ' пройден. Выберите усиление:');
  for (const p of pick){
    const b = box.appendChild(document.createElement('button'));
    b.textContent = p[0] + ' — ' + p[1]; b.onclick = () => take(p);
    b.style.cssText = 'padding:16px;font:bold 17px sans-serif;color:#fff;background:#22407a;border:2px solid #e0a526;border-radius:10px';
  }
}

// типы врагов: цвет кристалла над головой подсказывает, кто перед вами
const KINDS = [
  null,
  {kind:'runner', color:0x22c55e, hp:70, size:.85, spd:1.7},
  {kind:'tank', color:0xef4444, hp:220, size:1.25, spd:.6},
  {kind:'sniper', color:0xa855f7, hp:80, size:1, spd:.7, range:24, aim:.2, slow:1.8, power:1.6}
];
export function setKind(THREE, b, i){
  const k = KINDS[i % 4];
  if (!k || b.boss) return;
  const {color, hp, size, ...stats} = k;
  Object.assign(b, stats, {hp});
  b.root.scale.multiplyScalar(size);
  const mark = new THREE.Mesh(new THREE.OctahedronGeometry(.12), new THREE.MeshBasicMaterial({color}));
  mark.position.y = 2.25; mark.raycast = () => {}; b.root.add(mark);
}

// задания дня: три цели с наградой опытом, обновляются каждый день
const QUESTS = [['kill','Убейте 15 врагов',15,100], ['tank','Победите 3 танков (красные)',3,120], ['sniper','Победите 3 снайперов (фиолетовые)',3,120],
  ['win','Выиграйте 2 боя',2,150], ['parkour','Пройдите паркур',1,200]];
function today(){
  const day = new Date().toDateString(), n = Math.floor(Date.now()/864e5);
  try { const s = JSON.parse(localStorage.getItem('ls-quests')); if (s?.day === day) return s; } catch {}
  return {day, list:[0,1,2].map(i => ({q:(n+i) % QUESTS.length, have:0}))};
}
export function quest(type, toast){
  const s = today();
  for (const m of s.list){
    const [id, text, need, xp] = QUESTS[m.q];
    if (id !== type || m.have >= need) continue;
    if (++m.have === need){ addXp(xp, toast); setTimeout(() => toast('✅ ' + text + ': +' + xp + ' опыта'), 1200); }
  }
  try { localStorage.setItem('ls-quests', JSON.stringify(s)); } catch {}
}
export const questText = () => 'Задания дня: ' + today().list.map(m => { const [, text, need] = QUESTS[m.q]; return (m.have >= need ? '✅ ' : '') + text + ' ' + m.have + '/' + need; }).join(' · ');
