// Карта паркура внутри игры: одиночный режим и общий сервер (ветка parkour в Firebase)
export function createParkour({THREE, scene, camera, rig, beep, toast, addXp, onFinish}){
  const N = 35, plats = [], others = new Map(), group = new THREE.Group();
  const pk = {on:false, grounded:false};
  let hidden = [], save = 0, start = 0, done = 0, falls = 0, sent = 0, hudT = 0, net = null, unsub = [], time = 0, session = 0;
  const box = (w,h,d,color) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), new THREE.MeshLambertMaterial({color})); group.add(m); return m; };
  box(300,1,300,0xd9481c).position.set(0,-6,-60); // лава
  let y = 0, z = 0, air = 0;
  // секции по 7: прыжки, движущиеся, осыпающиеся, батуты, всё вместе
  for (let i=0;i<=N;i++){
    const check = i % 7 === 0, sec = Math.floor(i/7), k = i % 7;
    const type = check ? '' : sec === 1 && k > 2 ? 'move' : sec === 2 && k > 1 && k < 6 ? 'fall' : sec === 3 && (k === 2 || k === 5) ? 'jump'
      : sec === 4 ? ['move','fall','','jump','fall','move'][k-1] : '';
    const w = check ? 4 : sec === 4 && type !== 'jump' ? 2 : 2.6;
    const m = box(w,.4,w, i === N ? 0xffd700 : check ? 0x2ecc71 : {move:0x9b59b6, fall:0xe74c3c, jump:0xff9f1a}[type] ?? 0x3498db);
    const x = check ? 0 : Math.sin(i*1.9)*1.1;
    m.position.set(x, y-.2, z);
    plats.push({m, w, x, y, type, check, t:0});
    if (check && i){ // флаг чекпоинта
      const pole = box(.08,2.4,.08,0xffffff), flag = box(.7,.4,.05, i === N ? 0xffd700 : 0x2ecc71);
      pole.position.set(-1.8, y+1.2, z); flag.position.set(-1.45, y+2.2, z);
    }
    z -= check || k === 6 ? 4.6 : 4;
    y += type === 'jump' ? 1.4 : k % 3 === 0 ? .35 : 0;
  }
  for (let i=0;i<60;i++){ // облака и скалы вокруг для ощущения высоты
    const cloud = i % 2, side = i % 4 < 2 ? -1 : 1, size = 2 + (i*7)%5;
    const d = cloud ? box(size*2,size*.4,size,0xffffff) : box(size,size*3,size,0x7f6a55);
    d.position.set(side*(12 + (i*13)%20), cloud ? 8 + (i*3)%12 : -5, 10 - i*2.6);
  }
  const best = () => { try { return Number(localStorage.getItem('ls-pk-best')) || 0; } catch { return 0; } };
  const restore = () => plats.forEach(p => { p.t = 0; p.m.visible = true; });
  // декорации
  const lam = (c, e=0) => new THREE.MeshLambertMaterial({color:c, emissive:e});
  const add = (geo, m, x, y, z, parent=group) => { const o = new THREE.Mesh(geo, m); o.position.set(x,y,z); parent.add(o); return o; };
  const cube = new THREE.BoxGeometry(1,1,1), cone = new THREE.ConeGeometry(1,1,7), gem = new THREE.OctahedronGeometry(1), ball = new THREE.IcosahedronGeometry(1,0);
  const block = (w,h,d,m,x,y,z,parent) => { const o = add(cube,m,x,y,z,parent); o.scale.set(w,h,d); return o; };
  const stone = lam(0x64748b), grass = lam(0x4ade80), wood = lam(0x8b5a2b), leaf = lam(0x15803d), gold = lam(0xffd700, 0x6b4e00), cloud = lam(0xffffff, 0x555555), white = lam(0xf8fafc);
  const spin = [], bits = [];
  plats.forEach((p,i) => {
    // светлая кромка сверху (движется вместе с платформой) и сужающееся основание
    const top = add(cube, white, 0, .205, 0, p.m); top.scale.set(p.w*.8, .01, p.w*.8);
    const base = add(cone, stone, 0, -.7, 0, p.m); base.scale.set(p.w*.45, 1, p.w*.45); base.rotation.x = Math.PI;
    if (i % 2) return;
    const side = i % 4 ? 1 : -1, x = side*(7 + i%3*2), y = p.y - 1 + i%5*.4, z = p.m.position.z; // островки по бокам
    const rock = add(cone, stone, x, y-1.2, z); rock.rotation.x = Math.PI; rock.scale.set(1.8,2.4,1.8);
    block(2.6,.3,2.6, grass, x, y+.1, z);
    block(.25,1,.25, wood, x, y+.7, z); add(cone, leaf, x, y+1.8, z).scale.set(.9,1.6,.9);
    const c = add(gem, lam(0xa855f7, 0x581c87), x - side*.8, y+1, z+.8); c.scale.set(.25,.45,.25); spin.push(c);
  });
  for (let i=0;i<24;i++){ const c = add(ball, cloud, (i%2 ? 1 : -1)*(14 + i%5*4), 6 + i%4*3, 12 - i*7); c.scale.set(3,1,2); }
  const bubbles = Array.from({length:30}, (_,i) => add(ball, lam(0xfbbf24, 0xd97706), Math.sin(i*7)*14, -6, 5 - i*5));
  function sign(text, x, y, z){
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const t = new THREE.CanvasTexture(c); paint(c, t, text);
    add(new THREE.PlaneGeometry(3.2,.6), new THREE.MeshBasicMaterial({map:t, transparent:true}), x, y, z);
  }
  function arch(p, text, m){
    const z = p.m.position.z - 1.2;
    for (const x of [-1.8, 1.8]){ block(.3,3.2,.3, m, x, p.y+1.6, z); add(ball, gold, x, p.y+3.4, z).scale.setScalar(.3); }
    block(3.9,.7,.15, stone, 0, p.y+3.1, z); sign(text, 0, p.y+3.1, z+.09);
  }
  // сундуки-джекпоты на старте и финише
  const jackpot = (p, xp) => {
    const g = new THREE.Group(); g.position.set(p.w/2-.7, p.y, p.m.position.z - .4); group.add(g);
    block(.7,.4,.45, wood, 0,.2,0, g); block(.74,.12,.49, gold, 0,.46,0, g);
    for (let i=0;i<6;i++){ const c = add(gem, gold, Math.cos(i)*.3, .9 + i%3*.15, Math.sin(i)*.3, g); c.scale.set(.09,.12,.03); spin.push(c); }
    return {g, p, xp};
  };
  const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 96;
  const tex = new THREE.CanvasTexture(canvas);
  const hud = new THREE.Mesh(new THREE.PlaneGeometry(1.2,.15), new THREE.MeshBasicMaterial({map:tex, transparent:true, depthTest:false}));
  hud.position.set(0,.3,-1.2); hud.renderOrder = 999;
  const paint = (c, t, text) => {
    const g = c.getContext('2d'); g.clearRect(0,0,c.width,c.height);
    g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.lineWidth = 5; g.fillStyle = '#fff';
    g.strokeText(text,c.width/2,60); g.fillText(text,c.width/2,60); t.needsUpdate = true;
  };
  arch(plats[0], '🏁 СТАРТ', lam(0x22c55e)); arch(plats[N], '🏆 ФИНИШ', gold);
  const jackpots = [jackpot(plats[0], 20), jackpot(plats[N], 200)];
  function confetti(p){
    for (let i=0;i<80;i++){
      const o = add(cube, lam([0xef4444,0x22c55e,0x3b82f6,0xffd700][i%4]), p.m.position.x, p.y+2, p.m.position.z);
      o.scale.set(.08,.02,.08); bits.push({o, life:3, v:new THREE.Vector3(Math.random()*4-2, Math.random()*4+1, Math.random()*4-2)});
    }
  }
  function figure(name){
    const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({color:0x22d3ee});
    const body = new THREE.Mesh(new THREE.BoxGeometry(.5,1.3,.35), mat), h = new THREE.Mesh(new THREE.BoxGeometry(.35,.35,.35), mat);
    body.position.y = .65; h.position.y = 1.55;
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const t = new THREE.CanvasTexture(c); paint(c, t, name);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({map:t})); s.scale.set(2,.38,1); s.position.y = 2.1;
    g.add(body, h, s); g.to = new THREE.Vector3(); group.add(g); return g;
  }
  const head = () => camera.getWorldPosition(new THREE.Vector3());
  function place(){ // ставим игрока на последний чекпоинт
    const p = plats[save], h = head(); restore(); air = 0;
    rig.position.x += p.m.position.x - h.x; rig.position.z += p.m.position.z - h.z;
    pk.grounded = true; return [p.y, 0];
  }
  pk.begin = () => {
    pk.stop();
    hidden = [...scene.children.filter(o => o !== rig && !o.isLight && !o.material?.isShaderMaterial), ...camera.children].filter(o => o.visible);
    hidden.forEach(o => o.visible = false);
    scene.add(group); camera.add(hud);
    jackpots.forEach(j => j.g.visible = true); pk.on = true; save = 0; done = 0; falls = 0; start = performance.now();
    rig.rotation.set(0,0,0); camera.rotation.set(0,0,0);
    return place();
  };
  pk.stop = () => {
    session++;
    if (!pk.on) return;
    pk.on = false; scene.remove(group); camera.remove(hud);
    hidden.forEach(o => o.visible = true);
    unsub.forEach(f => f()); unsub = []; net?.leave(); net = null;
    for (const o of others.values()) group.remove(o);
    others.clear(); rig.position.set(0,0,20);
  };
  // F и dbRef берём из игры: вход в аккаунт уже сделан
  pk.connect = async (F, dbRef, nick, fail) => {
    const my = session, uid = F.auth.currentUser.uid, mine = dbRef('parkour/'+uid), n = String(nick || 'Игрок').slice(0,16);
    try { await F.set(mine, {n, x:0, y:0, z:0}); } catch { return fail(); }
    if (my !== session){ F.remove(mine); return; }
    net = {send:p => F.set(mine, {n, ...p}).catch(() => {}), leave:() => F.remove(mine).catch(() => {})};
    unsub.push(F.onValue(dbRef('.info/connected'), v => { if (v.val()) F.onDisconnect(mine).remove(); }));
    unsub.push(F.onValue(dbRef('parkour'), snap => {
      const all = snap.val() ?? {};
      for (const [id,p] of Object.entries(all)){
        if (id === uid) continue;
        let o = others.get(id);
        if (!o){ o = figure(String(p.n).slice(0,16)); o.position.set(+p.x||0, +p.y||0, +p.z||0); others.set(id,o); }
        o.to.set(+p.x||0, +p.y||0, +p.z||0);
      }
      for (const [id,o] of others) if (!all[id]){ group.remove(o); others.delete(id); }
    }, fail));
  };
  pk.update = (dt, y, v) => {
    time = Date.now()/1000; // у всех игроков платформы движутся одинаково
    let h = head();
    for (const p of plats) if (p.type === 'move'){
      const old = p.m.position.x; p.m.position.x = p.x + Math.sin(time*1.2 + p.y*3)*1.3;
      if (pk.grounded && Math.abs(y - p.y) < .01 && Math.abs(h.z - p.m.position.z) < p.w/2 && Math.abs(h.x - old) < p.w/2+.2) rig.position.x += p.m.position.x - old;
    }
    h = head();
    const was = y; v -= 9.8*dt; y += v*dt; pk.grounded = false;
    for (const p of plats) if (p.t){ // красные: пропадают через 0,8 с и возвращаются
      p.t += dt; p.m.visible = p.t < .8 ? Math.floor(p.t*10) % 2 === 0 || p.t < .4 : false;
      if (p.t > 3){ p.t = 0; p.m.visible = true; }
    }
    plats.forEach((p,i) => {
      if (p.t >= .8) return;
      const r = p.w/2 + .2;
      if (v <= 0 && was >= p.y - .05 && y <= p.y && Math.abs(h.x - p.m.position.x) < r && Math.abs(h.z - p.m.position.z) < r){
        y = p.y; v = 0; pk.grounded = true;
        if (p.check && i > save){ save = i; beep(900,.15); }
        if (p.type === 'fall' && !p.t) p.t = .001;
        if (p.type === 'jump'){ v = 7; pk.grounded = false; }
        if (i === N && !done){
          done = (performance.now() - start)/1000; confetti(p); beep(1200,.4); onFinish();
          if (!best() || done < best()) try { localStorage.setItem('ls-pk-best', done.toFixed(1)); } catch {}
        }
      }
    });
    // ещё 0,15 с после края платформы прыжок срабатывает
    if (pk.grounded) air = 0; else if ((air += dt) < .15 && v <= 0 && air > 0) pk.grounded = true;
    if (y < plats[save].y - 5){ falls++; [y, v] = place(); }
    for (const j of jackpots) if (j.g.visible && Math.abs(y - j.p.y) < .5 && Math.hypot(h.x - j.g.position.x, h.z - j.g.position.z) < .9){
      j.g.visible = false; addXp(j.xp, toast); toast('💰 Джекпот: +' + j.xp + ' опыта'); beep(1500,.3); confetti(j.p);
    }
    for (const c of spin) c.rotation.y += dt*2;
    bubbles.forEach((b,i) => { const k = (time*.4 + i*.37) % 1; b.scale.setScalar(Math.sin(k*Math.PI)*.6 + .01); b.position.y = -5.5 + k*.6; });
    for (let i=bits.length-1;i>=0;i--){ const b = bits[i]; b.v.y -= 4*dt; b.o.position.addScaledVector(b.v, dt); b.o.rotation.x += dt*6; if ((b.life -= dt) <= 0){ group.remove(b.o); b.o.material.dispose(); bits.splice(i,1); } }
    for (const o of others.values()) o.position.lerp(o.to, Math.min(1, dt*12));
    if ((sent += dt) > .1 && net){ sent = 0; net.send({x:+h.x.toFixed(2), y:+y.toFixed(2), z:+h.z.toFixed(2)}); }
    if ((hudT += dt) > .2){ hudT = 0; paint(canvas, tex, (done ? '🏆 ' + done.toFixed(1) : '⏱ ' + ((performance.now()-start)/1000).toFixed(0)) + ' с · ' + save/7 + '/5 · падений ' + falls + (best() ? ' · рекорд ' + best() : '') + (net ? ' · игроков ' + (others.size+1) : '')); }
    return [y, v];
  };
  return pk;
}
