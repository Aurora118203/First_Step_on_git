// Vòng lặp chính: điều khiển, bắn, sinh gà, tính điểm, giao diện.
(function () {
  'use strict';
  const CG = window.CG, { clamp, lerp, rand, pick } = CG;
  const $ = (id) => document.getElementById(id);

  const ROUND = 60, FOV = 72, ZOOM_FOV = 30, RANGE = 125, EYE = 1.75, WADE = 0.95, JUMP = 6.2, GRAVITY = 17;
  const COMBO_TIME = 4, BOSS_FIRST = 38, BOSS_EVERY = 45, SNAKE_FIRST = 5;
  // Số liệu luật chơi, trang hướng dẫn đọc thẳng từ đây.
  const RULES = Object.freeze({
    round: ROUND, comboTime: COMBO_TIME, chainStep: 3, maxMult: 5, far: 28, multi: 25, level: 20,
    addTime: 6, frenzy: 7, slow: 6, bossTime: 10, bossSteal: 8,
    hp: 5, shield: 2, immune: 6, bossDmg: 2, bossHeal: 2, weak: 2, faceRate: 0.1, face: 1.5,
    topLevel: 11, snakeTop: 190, snakes: 6, waveFrom: 120, push: 28, rest: 5, // giới hạn độ khó: gà nhanh tới 3:20, rắn tới 3:10
    fogCaps: 5, fogSize: 9, fogTime: 6, fogStun: 1, fogSlow: 0.4, fogRegrow: 25
  });

  const store = {
    get(k, d) { try { const v = localStorage.getItem('sanga.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('sanga.' + k, JSON.stringify(v)); } catch (e) { /* chế độ riêng tư */ } }
  };

  const canvas = $('gameCanvas');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    $('noWebgl').hidden = false;
    $('menu').hidden = true;
    return;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 1200);
  camera.rotation.order = 'YXZ';
  const world = CG.createWorld(scene);
  const player = { x: 0, z: 0, y: 0, yaw: -0.12, pitch: -0.03 };
  const audio = CG.createAudio(player);
  const fx = CG.createEffects(scene, world);
  const weapon = CG.createWeapon(audio);

  const isTouch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  const settings = Object.assign({ sens: 1, high: !isTouch, muted: false, sky: 'auto', leftFire: 'always', mode: 'time' }, store.get('settings', {}));
  const board = CG.createBoard(store);
  const online = CG.createOnline(store, board, isTouch ? 'm' : 'w', () => { drawRanks(); info.refresh(); });
  const game = (CG.game = {
    rules: RULES, mode: settings.mode === 'snake' ? 'snake' : 'time', hp: RULES.hp, shield: 0, immune: 0, lastEntry: null,
    scene, camera, world, player, audio, fx, weapon, settings,
    state: 'menu', level: 1, chickens: [], pickups: [], score: 0, time: ROUND, elapsed: 0,
    chain: 0, chainT: 0, frenzy: 0, slow: 0, stats: null, faces: CG.createFaces(store, renderer)
  });
  const fog = (game.fog = CG.createFog(game));

  // Chống can thiệp, chỉ bật trên trang công khai. Góc nhìn, đạn, điểm, máu... chỉ được đổi bên trong các hàm bọc bằng own();
  // nếu giữa hai lần chạy mà số đã khác đi thì có script bên ngoài sửa, và ván đó không được tính điểm.
  const LIVE = location.protocol === 'https:';
  let trapped = LIVE && CG.trapped, spoiled = false, seal = null, depth = 0;
  const vitals = () => [player.x, player.y, player.z, player.yaw, player.pitch, weapon.ammo, weapon.cd, weapon.MAX, game.mode, game.score, game.hp, game.shield, game.immune, game.time, game.elapsed, game.frenzy, game.slow, game.chain];
  const own = (fn) => function (...a) {
    if (LIVE && !depth && seal && (game.state === 'playing' || game.state === 'paused') && vitals().some((v, i) => !Object.is(v, seal[i]))) spoiled = true;
    depth++;
    try { return fn(...a); } finally { if (!--depth) seal = LIVE && vitals(); }
  };
  // Bỏ các cú chuột, phím, chạm do script giả lập.
  if (LIVE) ['mousemove', 'mousedown', 'keydown', 'pointerdown', 'pointermove', 'touchstart', 'touchmove'].forEach((n) =>
    window.addEventListener(n, (e) => { if (!e.isTrusted) e.stopImmediatePropagation(); }, { capture: true, passive: true }));

  const keys = {}, touch = { move: null, look: null, mx: 0, my: 0 };
  let zoomOn = false, zoom = 0, shake = 0, lookX = 0, lookY = 0, vx = 0, vz = 0;
  const fire = { mouse: false, left: false, right: false }; // các nguồn đang giữ cò
  let vy = 0, jumpT = 0; // tốc độ nhảy; jumpT nhớ cú bấm Space thêm một chút
  let atEdge = false, wadeT = 0, spawnT = 0, snakeT = 0, snakeSeen = false, calm = false, nextBoss = BOSS_FIRST, lastTick = 0, wasLocked = false;
  document.body.classList.toggle('touch', isTouch);

  // ---------- Kích thước và chất lượng ----------
  let resScale = 1;
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.high ? 1.75 : 1) * resScale);
    renderer.setSize(w, h, false);
    camera.aspect = weapon.camera.aspect = w / h;
    camera.updateProjectionMatrix();
    weapon.camera.fov = w < h ? 64 : 52;
    weapon.camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  function applySettings() {
    world.setQuality(settings.high);
    audio.setMuted(settings.muted);
    $('muteBtn').textContent = settings.muted ? '🔇' : '🔊';
    document.querySelectorAll('.sens').forEach((e) => { e.value = settings.sens; });
    document.querySelectorAll('.quality').forEach((e) => { e.checked = settings.high; });
    document.querySelectorAll('.sky').forEach((e) => { e.value = settings.sky; });
    document.querySelectorAll('.leftfire').forEach((e) => { e.value = settings.leftFire; });
    resize();
    store.set('settings', settings);
  }

  // ---------- Thời điểm trong ngày ----------
  function skyTime() {
    const fixed = { day: 0, dusk: 1, night: 2 }[settings.sky];
    if (fixed !== undefined) return fixed;
    // Tự chuyển: ngày, hoàng hôn quanh giây 35, đêm từ giây 65.
    const e = game.state === 'menu' ? 0 : game.elapsed;
    return CG.smooth(10, 32, e) + CG.smooth(40, 65, e);
  }
  function applySky() { world.setTime(skyTime()); weapon.matchLight(world); }

  // ---------- Giao diện ----------
  const hud = { score: $('scoreValue'), time: $('timeValue'), timer: $('timer'), ammo: $('ammo'), combo: $('combo'), comboBar: $('comboBar'), level: $('levelValue'), boss: $('bossBar'), bossFill: $('bossFill'), power: $('power'), cross: $('crosshair') };
  for (let i = 0; i < weapon.MAX; i++) hud.ammo.appendChild(document.createElement('i'));
  const cache = {};
  const put = (k, v, fn) => { if (cache[k] !== v) { cache[k] = v; fn(v); } };
  const mult = () => Math.min(RULES.maxMult, 1 + Math.floor(game.chain / RULES.chainStep));
  const survival = () => game.mode === 'snake';
  for (let i = 0; i < RULES.hp; i++) { const h = document.createElement('i'); h.textContent = '❤️'; $('hearts').appendChild(h); }

  function drawHud() {
    put('score', game.score, (v) => { hud.score.textContent = v; });
    put('mode', game.mode, () => { hud.timer.hidden = survival(); $('hp').hidden = !survival(); });
    put('time', Math.max(0, Math.ceil(game.time)), (v) => { hud.time.textContent = v; hud.timer.classList.toggle('low', v <= 10); });
    put('level', game.level, (v) => { hud.level.textContent = v; });
    put('ammo', (game.frenzy > 0 ? 'f' : '') + weapon.ammo, () => {
      hud.ammo.classList.toggle('frenzy', game.frenzy > 0);
      [...hud.ammo.children].forEach((e, i) => e.classList.toggle('used', game.frenzy <= 0 && i >= weapon.ammo));
    });
    put('combo', game.chain > 1 ? `${game.chain} liên tiếp  ×${mult()}` : '', (v) => { hud.combo.textContent = v; hud.comboBar.parentNode.hidden = !v; });
    if (game.chain > 1) hud.comboBar.style.width = clamp(game.chainT / COMBO_TIME, 0, 1) * 100 + '%';
    put('leftFire', isTouch && (settings.leftFire === 'always' || (settings.leftFire === 'zoom' && zoomOn)), (v) => { $('fireLeft').hidden = !v; if (!v) fire.left = false; });
    const p = [];
    if (game.frenzy > 0) p.push('🔥 ' + Math.ceil(game.frenzy) + 's');
    if (game.slow > 0) p.push('🐌 ' + Math.ceil(game.slow) + 's');
    if (survival()) {
      if (game.shield > 0) p.push('🛡️ ×' + game.shield);
      if (game.immune > 0) p.push('✨ ' + Math.ceil(game.immune) + 's');
      put('hp', game.hp, (v) => { [...$('hearts').children].forEach((e, i) => e.classList.toggle('lost', i >= v)); $('hp').classList.toggle('low', v <= 1); });
      put('guard', game.immune > 0 ? 'immune' : game.shield > 0 ? 'shield' : '', (v) => { $('hp').classList.toggle('immune', v === 'immune'); $('hp').classList.toggle('shield', v === 'shield'); });
    }
    drawThreat();
    put('power', p.join('   '), (v) => { hud.power.textContent = v; });
    const b = game.chickens.find((c) => c.type === 'boss' && c.shootable);
    put('boss', b ? b.hp : -1, (v) => { hud.boss.hidden = v < 0; if (b) hud.bossFill.style.width = v / b.maxHp * 100 + '%'; });
  }

  // Mũi tên đỏ chỉ hướng con rắn gần nhất đang ở ngoài tầm nhìn.
  function drawThreat() {
    let near = null, nd = 1e9;
    for (const c of game.chickens) if (c.type === 'snake' && c.alive) { const d = c.dist(); if (d < nd) { nd = d; near = c; } }
    let a = null;
    if (near) {
      const r = CG.wrapAngle(Math.atan2(-(near.pos.x - player.x), -(near.pos.z - player.z)) - player.yaw);
      if (Math.abs(r) > Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) * 0.92) a = Math.round(-r * 57.3);
    }
    put('threatOn', a !== null, (v) => { $('threat').hidden = !v; });
    if (a !== null) put('threat', a, (v) => { $('threat').style.transform = `rotate(${v}deg)`; });
  }

  let toastT = 0;
  function toast(text, cls, secs) {
    const e = $('toast');
    e.textContent = text;
    e.className = 'show ' + (cls || '');
    toastT = secs || 1.7;
  }
  const tmp = new THREE.Vector3();
  function popup(pos, text, cls) {
    tmp.copy(pos).project(camera);
    if (tmp.z > 1) return;
    const e = document.createElement('div');
    e.className = 'pop ' + (cls || '');
    e.textContent = text;
    e.style.left = (tmp.x * 0.5 + 0.5) * 100 + '%';
    e.style.top = (0.5 - tmp.y * 0.5) * 100 + '%';
    $('pops').appendChild(e);
    setTimeout(() => e.remove(), 1000);
  }
  function flashCross(cls) {
    hud.cross.classList.remove('hit', 'kill');
    void hud.cross.offsetWidth;
    hud.cross.classList.add(cls);
  }

  // ---------- Bắn ----------
  const dir = new THREE.Vector3(), eye = new THREE.Vector3(), q = new THREE.Vector3(), muzzle = new THREE.Vector3(), end = new THREE.Vector3(), right = new THREE.Vector3();

  function aimDir() {
    const cp = Math.cos(player.pitch);
    return dir.set(-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp);
  }
  function hill(from, x, y, z) { // đồi đất che khuất đường nhìn tới một điểm
    for (let i = 1; i < 24; i++) {
      const t = i / 24;
      if (world.heightAt(lerp(from.x, x, t), lerp(from.z, z, t)) > lerp(from.y, y, t) + 0.15) return true;
    }
    return false;
  }
  const blocked = (to) => hill(eye, to.x, to.y, to.z);
  function groundHit(d) {
    let prev = 0;
    for (let t = 0.8; t < RANGE; t += 0.6 + t * 0.02) {
      q.copy(eye).addScaledVector(d, t);
      const h = world.heightAt(q.x, q.z), wet = h < world.WATER_Y;
      if (q.y < Math.max(h, world.WATER_Y)) return { t: (t + prev) / 2, wet };
      prev = t;
    }
    return null;
  }
  // Chùm đạn nở theo khoảng cách; ngắm (zoom) thì chụm hơn.
  function targetsInCone(list) {
    const spread = lerp(0.02, 0.012, zoom) + (isTouch ? 0.012 : 0), out = [];
    for (const c of list) {
      if (!c.shootable) continue;
      if (c.mark && c.mark.visible) { // điểm yếu của Gà trùm: phải ngắm trúng vòng, đạn nở được tính rất ít
        const along = q.copy(c.weakPos).sub(eye).dot(dir), off = Math.sqrt(Math.max(0, q.lengthSq() - along * along));
        if (along > 0.5 && along < RANGE && off < c.weakR + along * spread * 0.3 && !blocked(c.weakPos)) { out.push({ c, along, weak: true }); continue; }
      }
      for (const ctr of c.spots || [c.center]) {
        const along = q.copy(ctr).sub(eye).dot(dir);
        if (along < 0.5 || along > RANGE) continue;
        const off = Math.sqrt(Math.max(0, q.lengthSq() - along * along));
        if (off < c.radius + along * spread && !blocked(ctr)) { out.push({ c, along }); break; }
      }
    }
    return out.sort((a, b) => a.along - b.along);
  }

  const shoot = own(function () {
    if (!weapon.tryFire(game.frenzy > 0)) return;
    aimDir();
    eye.copy(camera.position);
    game.stats.shots++;
    const eggs = targetsInCone(game.pickups), hits = targetsInCone(game.chickens), caps = targetsInCone(fog.caps);

    right.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    muzzle.copy(eye).addScaledVector(dir, 1.3).addScaledVector(right, 0.22 * (1 - zoom)).setY(eye.y + dir.y * 1.3 - 0.13);
    const dist = hits.length ? hits[0].along : 0;
    for (let i = 0; i < 6; i++) {
      const s = lerp(0.022, 0.012, zoom), d = end.copy(dir).add(tmp.set(rand(-s, s), rand(-s, s), rand(-s, s))).normalize().clone();
      const g = groundHit(d), len = dist || (g ? g.t : RANGE);
      end.copy(eye).addScaledVector(d, len);
      fx.tracer(muzzle, end);
      if (!dist && g && i < 3) {
        if (g.wet) { fx.splash(end.x, end.z); if (!i) audio.splash(end); } else fx.dust(end, 5);
      }
    }
    for (const b of world.bushes) if (CG.segDist(eye.x, eye.z, eye.x + dir.x * 70, eye.z + dir.z * 70, b.x, b.z) < 1.2 && !b.busy) b.shake = Math.max(b.shake, 0.4);
    player.pitch = clamp(player.pitch + lerp(0.018, 0.009, zoom), -1.3, 1.3);
    shake = Math.max(shake, 0.25);

    if (eggs.length) eggs.forEach((e) => collect(e.c));
    caps.forEach((e) => fog.burst(e.c));
    if (hits.length) {
      game.stats.hits++;
      let kills = 0;
      for (const h of hits) if (h.c.hit(dir, h.weak ? RULES.weak : 1)) { kills++; onKill(h.c, h.along); } else {
        fx.feathers(h.weak ? h.c.weakPos : h.c.center, [h.c.T.body, h.weak ? 0xffd23e : h.c.T.wing], h.weak ? 18 : 9);
        audio.bossHit(h.c.pos);
        if (h.weak) { popup(tmp.copy(h.c.pos).setY(h.c.pos.y + h.c.T.scale * 1.75), `×${RULES.weak}`, 'gold'); audio.weak(); }
        game.chainT = COMBO_TIME;
      }
      if (kills > 1) {
        const bonus = RULES.multi * (kills - 1) * mult();
        game.score += bonus;
        toast(`1 phát ${kills} con! +${bonus}`, 'gold');
      }
      flashCross(kills ? 'kill' : 'hit');
    } else if (!eggs.length && !caps.length && game.frenzy <= 0) {
      game.chain = 0; // bắn trượt là mất chuỗi
    } else if (eggs.length || caps.length) flashCross('hit');
    for (const c of game.chickens) if (c.alive) { c.scare(); if (c.mark && c.shootable) c.moveWeak(); }
  });

  function onKill(c, d) {
    const S = game.stats, far = d > RULES.far ? Math.round(d - RULES.far) : 0, snake = c.type === 'snake';
    game.chain++; game.chainT = COMBO_TIME;
    const lucky = c.face && c.type !== 'boss'; // con mang mặt bạn bè được nhiều điểm hơn, trừ Gà trùm
    const pts = Math.round((c.T.score + far) * (lucky ? RULES.face : 1)) * mult();
    game.score += pts;
    if (snake) S.snakes++; else S.kills++;
    S.combo = Math.max(S.combo, game.chain);
    S.far = Math.max(S.far, d);
    fx.feathers(c.center, [c.T.body, c.T.wing, c.T.tail], c.type === 'boss' ? 90 : 20);
    popup(c.center, '+' + pts + (lucky ? ` 😀×${RULES.face}` : '') + (far >= 10 ? '  bắn xa ' + Math.round(d) + 'm' : ''), lucky || c.type === 'gold' || c.type === 'boss' ? 'gold' : far >= 10 ? 'far' : '');
    if (lucky && !store.get('faceTip', false)) { store.set('faceTip', true); toast(`😀 Con mang mặt: ×${RULES.face} điểm! Thêm ảnh bạn bè ở menu`, 'gold', 3.5); }
    if (snake) audio.snakeDie(c.pos); else audio.squawk(c.pos);
    audio.ding(game.chain);
    if (c.type === 'boss') {
      if (survival()) { heal(RULES.bossHeal); toast(`Hạ Gà trùm! +${RULES.bossHeal} máu`, 'gold'); }
      else { game.time += RULES.bossTime; toast(`Hạ Gà trùm! +${RULES.bossTime} giây`, 'gold'); }
      audio.power();
    } else if (Math.random() < (c.type === 'gold' ? 1 : survival() ? (game.hp < RULES.hp || game.shield < RULES.shield ? 0.13 : 0.04) : 0.13) && game.pickups.length < 2) {
      game.pickups.push(new CG.Pickup(game, choosePickup(), c.pos));
    }
  }
  function choosePickup() {
    if (!survival()) return Math.random() < Math.max(0.25, 0.6 - game.level * 0.05) ? 'time' : pick(['frenzy', 'slow', 'fog']);
    const bag = ['immune', 'fog'];
    if (game.hp < RULES.hp) bag.push('heart', 'heart', 'heart');
    if (game.shield < RULES.shield) bag.push('shield', 'shield');
    return pick(bag);
  }
  function heal(n) { game.hp = Math.min(RULES.hp, game.hp + n); }
  function collect(p) {
    if (p.kind === 'time') game.time += RULES.addTime;
    else if (p.kind === 'frenzy') { game.frenzy = RULES.frenzy; weapon.reset(); }
    else if (p.kind === 'slow') game.slow = RULES.slow;
    else if (p.kind === 'fog') { fog.cloud(player.x, player.z); audio.poof(player); }
    else if (p.kind === 'heart') heal(1);
    else if (p.kind === 'shield') game.shield = Math.min(RULES.shield, game.shield + 1);
    else game.immune = RULES.immune;
    fx.feathers(p.center, [p.P.color, 0xffffff], 16);
    toast(p.P.text, 'gold');
    audio.power();
    p.dispose();
  }

  // Trùm: rung đất khi bước, tới nơi thì cướp thời gian (Sinh tồn: mất máu).
  game.bossStep = (c, d) => { audio.stomp(c.pos); shake = Math.max(shake, clamp(0.55 - d * 0.012, 0, 0.45)); fx.dust(c.pos, 5); };
  function ouch() {
    game.chain = 0; shake = 1.2;
    $('hurt').classList.remove('on'); void $('hurt').offsetWidth; $('hurt').classList.add('on');
    audio.hurt();
  }
  function damage(n, text) {
    if (game.immune > 0) { toast('Miễn thương!', 'gold'); audio.block(); return; }
    if (game.shield > 0) { game.shield--; toast('Khiên đỡ được!', 'gold'); audio.block(); shake = Math.max(shake, 0.6); return; }
    game.hp = Math.max(0, game.hp - n);
    toast(`${text} -${n} máu`, 'bad');
    ouch();
  }
  game.bossReached = (c) => {
    if (survival()) damage(RULES.bossDmg, 'Gà trùm mổ!');
    else { game.time -= RULES.bossSteal; toast(`Gà trùm cướp ${RULES.bossSteal} giây!`, 'bad'); ouch(); }
    fx.feathers(c.center, [c.T.body, c.T.wing], 50);
    c.dispose();
  };
  game.snakeBite = (c) => { damage(1, 'Rắn cắn!'); fx.dust(c.pos, 8); };
  // Rắn nhanh dần tới 3 phút 10 giây rồi thôi: từ đó mỗi con ngẫu nhiên 14 đến 18 m/giây, chủ yếu 14 và 15.
  const TOP_SPEED = [[14, 0.4], [15, 0.35], [16, 0.12], [17, 0.08], [18, 0.05]];
  game.snakeSpeed = () => {
    if (game.elapsed < RULES.snakeTop) return (4.6 + game.elapsed * 0.05) * rand(0.92, 1.08);
    let r = Math.random();
    for (const [v, p] of TOP_SPEED) if ((r -= p) < 0) return v;
    return 14;
  };
  game.snakeHiss = (c) => {
    audio.hiss(c.pos, 1.2);
    popup(end.set(c.pos.x, c.pos.y + 2, c.pos.z), 'xì xì…', 'hiss');
    if (!snakeSeen) { snakeSeen = true; toast('Rắn! Bắn trước khi nó cắn', 'bad'); }
  };

  // ---------- Sinh gà ----------
  function pickBush() {
    const free = world.bushes.filter((b) => { const d = Math.hypot(b.x - player.x, b.z - player.z); return !b.busy && d > 9 && d < 66; });
    // Đa số chui ra trong tầm nhìn, đôi khi ở sau lưng để phải lắng nghe.
    // Bụi bị gò hay bờ hồ che thì để sau cùng, vì gà ở đó không bắn được.
    const open = free.filter((b) => !hill(camera.position, b.x, world.heightAt(b.x, b.z) + 0.86, b.z));
    const seen = open.filter((b) => Math.abs(CG.wrapAngle(Math.atan2(-(b.x - player.x), -(b.z - player.z)) - player.yaw)) < 0.85);
    return seen.length && Math.random() < 0.82 ? pick(seen) : open.length ? pick(open) : free.length ? pick(free) : null;
  }
  function chooseType() {
    const L = game.level, w = { white: 10, brown: 2 + L * 1.6, flyer: 2.5 + L * 1.5, swimmer: 2.6, gold: 0.5 + L * 0.12 };
    let r = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
    for (const k in w) if ((r -= w[k]) <= 0) return k;
    return 'white';
  }
  game.spawn = function (type, bush) {
    if (type !== 'swimmer' && !(bush = bush || pickBush())) return null;
    const c = new CG.Chicken(game, type, bush || null);
    game.chickens.push(c);
    return c;
  };
  // Khoảng cách giữa hai con rắn: rút dần tới 1,2 giây, sau 4 phút thì rất chậm tới 0,7 ở phút thứ 10.
  const snakeGap = (e) => Math.max(5.4 / (1 + e / 65), lerp(1.2, 0.7, clamp((e - 240) / 360, 0, 1)));
  // Từ phút thứ 2 rắn ra theo đợt: dồn một lúc rồi cho thở vài giây.
  const resting = (e) => e >= RULES.waveFrom && (e - RULES.waveFrom) % (RULES.push + RULES.rest) >= RULES.push;
  function snakeSpawner(dt) {
    snakeT -= dt;
    const rest = resting(game.elapsed);
    if (rest !== calm) { calm = rest; toast(rest ? 'Tạm yên…' : 'Đợt rắn mới!', rest ? '' : 'bad'); }
    if (rest || snakeT > 0) return;
    const out = game.chickens.filter((c) => c.type === 'snake' && c.alive).length;
    if (out >= Math.min(RULES.snakes, 1 + Math.floor(game.elapsed / 30))) return;
    const near = world.bushes.filter((b) => { const d = Math.hypot(b.x - player.x, b.z - player.z); return !b.busy && d > 15 && d < 42; });
    const seen = near.filter((b) => Math.abs(CG.wrapAngle(Math.atan2(-(b.x - player.x), -(b.z - player.z)) - player.yaw)) < 0.8);
    const list = seen.length && Math.random() < 0.75 ? seen : near;
    if (!list.length) return;
    game.chickens.push(new CG.Snake(game, pick(list)));
    snakeT = snakeGap(game.elapsed) * rand(0.8, 1.25);
  }
  function spawner(dt) {
    if (survival()) snakeSpawner(dt);
    const alive = game.chickens.filter((c) => c.alive && c.type !== 'snake').length, cap = survival() ? Math.min(8, 4 + game.level) : Math.min(14, 5 + game.level);
    spawnT -= dt;
    if (spawnT <= 0 && alive < cap) {
      const type = chooseType();
      if (type === 'swimmer' && game.chickens.filter((c) => c.type === 'swimmer' && c.alive).length >= 2) return;
      game.spawn(type);
      if (type === 'white' && Math.random() < 0.3) game.spawn('white'); // đi theo đôi
      spawnT = Math.max(0.42, 1.35 - game.level * 0.13) * rand(0.7, 1.3);
    }
    if (game.elapsed > nextBoss && !game.chickens.some((c) => c.type === 'boss' && c.alive)) {
      const far = world.bushes.filter((b) => { const d = Math.hypot(b.x - player.x, b.z - player.z); return !b.busy && d > 32 && d < 60 && Math.abs(CG.wrapAngle(Math.atan2(-(b.x - player.x), -(b.z - player.z)) - player.yaw)) < 1.2; });
      if (far.length) {
        nextBoss = game.elapsed + BOSS_EVERY;
        game.spawn('boss', pick(far));
        toast('⚠ Gà trùm! Bắn vào vòng đỏ', 'bad');
      }
    }
  }

  // ---------- Trạng thái ----------
  function show(id) { ['menu', 'pause', 'gameOver', 'info'].forEach((k) => { $(k).hidden = k !== id; }); document.body.classList.toggle('playing', !id); }
  function lock() {
    if (isTouch || !canvas.requestPointerLock) return;
    // Xin chuyển động chuột gốc để tránh góc nhìn bị giật; máy không hỗ trợ thì khóa chuột kiểu thường.
    const plain = () => { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { /* vẫn chơi được bằng chuột thường */ }); } catch (e) { /* như trên */ } };
    try {
      const p = canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch((e) => { if (e.name === 'NotSupportedError' && game.state === 'playing') plain(); });
    } catch (e) { plain(); }
  }
  // Điện thoại: vào trận là toàn màn hình, thoát ra (nút, phím Back, vuốt) thì tạm dừng.
  const root = document.documentElement;
  const standalone = navigator.standalone === true || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  const askFull = root.requestFullscreen || root.webkitRequestFullscreen;
  const canFull = isTouch && !standalone && !!askFull;
  const fullEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  let wasFull = false;
  document.body.classList.toggle('canfull', canFull);
  $('iosHint').hidden = !isTouch || standalone || !!askFull;
  function goFull() {
    if (!canFull || fullEl()) return;
    const turn = () => { try { const o = screen.orientation.lock('landscape'); if (o && o.catch) o.catch(() => { /* máy không cho khóa hướng */ }); } catch (e) { /* như trên */ } };
    try { const p = askFull.call(root, { navigationUI: 'hide' }); if (p && p.then) p.then(turn, () => { /* bị từ chối thì vẫn chơi được */ }); else turn(); } catch (e) { /* như trên */ }
  }
  function leaveFull() {
    pause();
    if (fullEl()) { const p = (document.exitFullscreen || document.webkitExitFullscreen).call(document); if (p && p.catch) p.catch(() => {}); }
  }
  ['fullscreenchange', 'webkitfullscreenchange'].forEach((n) => document.addEventListener(n, () => {
    const on = !!fullEl();
    if (!on && wasFull) pause();
    wasFull = on;
  }));

  function clearInput() { for (const k in keys) delete keys[k]; zoomOn = fire.mouse = fire.left = fire.right = false; touch.move = touch.look = null; touch.mx = touch.my = 0; }

  function clearField() {
    game.chickens.concat(game.pickups).forEach((o) => { if (!o.removed) o.dispose(); });
    game.chickens = []; game.pickups = [];
    fog.reset();
  }
  function toMenu() { clearField(); game.state = 'menu'; Object.assign(player, { x: 0, z: 0, y: 0, pitch: -0.03 }); refreshMenu(); show('menu'); online.sync(); }
  const LEAD = {
    time: `Có ${ROUND} giây. Bụi cây rung là gà sắp chui ra. Bắn càng xa, càng liên tiếp thì càng nhiều điểm.`,
    snake: `Không tính giờ, chỉ có ${RULES.hp} máu. Nghe xì xì là rắn sắp chui ra: bắn trúng trước khi nó cắn!`
  };
  function refreshMenu() {
    document.querySelectorAll('#modes button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === game.mode));
    $('lead').textContent = LEAD[game.mode];
    drawRanks();
  }
  function drawRanks() {
    const name = survival() ? 'Sinh tồn' : 'Tính giờ';
    CG.drawRank($('menu'), CG.rankSource(board, online, game.mode, undefined), name);
    CG.drawRank($('gameOver'), CG.rankSource(board, online, game.mode, game.lastEntry), name);
  }
  // Nickname nhập một lần ở menu, lần sau tự nhớ.
  function saveName() { board.setName($('nameInput').value); $('nameInput').value = board.name; drawRanks(); }
  function begin() {
    saveName();
    if (!board.name) { $('nameHint').textContent = 'Nhập nickname để lên bảng xếp hạng nhé!'; $('nameInput').focus(); return; }
    if (CG.badName(board.name)) { $('nameHint').textContent = 'Nickname này không phù hợp, bạn chọn tên khác nhé!'; $('nameInput').focus(); return; }
    start();
  }
  window.addEventListener('resize', drawRanks);

  const start = own(function () {
    clearField(); spoiled = false;
    Object.assign(game, { hp: RULES.hp, shield: 0, immune: 0, lastEntry: null, state: 'playing', score: 0, time: ROUND, elapsed: 0, level: 1, chain: 0, chainT: 0, frenzy: 0, slow: 0, stats: { shots: 0, hits: 0, kills: 0, snakes: 0, combo: 0, far: 0 } });
    Object.assign(player, { x: 0, z: 0, y: 0, yaw: -0.12, pitch: -0.03 });
    spawnT = 0.3; snakeT = SNAKE_FIRST; snakeSeen = calm = false; nextBoss = BOSS_FIRST; lastTick = 0; shake = 0; vx = vz = vy = jumpT = 0;
    world.bushes.forEach((b) => { b.busy = false; });
    weapon.reset(); clearInput(); audio.init(); show(null); lock(); goFull();
    if (document.activeElement) document.activeElement.blur();
    toast('Để ý bụi cây rung!');
    online.begin();
  });
  function pause() {
    if (game.state !== 'playing') return;
    game.state = 'paused'; clearInput(); show('pause');
    if (document.pointerLockElement) document.exitPointerLock();
  }
  function resume() {
    if (game.state !== 'paused') return;
    game.state = 'playing'; clearInput(); audio.init(); show(null); lock(); goFull();
    if (document.activeElement) document.activeElement.blur();
  }
  const finish = own(function () {
    game.state = 'over'; game.time = 0;
    clearInput();
    const voided = spoiled || trapped, S = game.stats, record = !voided && game.score > board.best(game.mode);
    const entry = { n: board.name || 'Bạn', s: game.score, k: S.kills + S.snakes, t: Math.round(game.elapsed), d: Date.now() };
    online.stamp(entry);
    const rank = voided ? 0 : board.add(game.mode, entry);
    $('voided').hidden = !voided;
    game.lastEntry = rank ? entry : null;
    $('overTitle').textContent = survival() ? 'Hết máu!' : 'Hết giờ!';
    $('finalScore').textContent = game.score;
    $('record').hidden = !record;
    const rows = [['Kỷ lục', board.best(game.mode)], ['Gà hạ được', S.kills], ['Độ chính xác', (S.shots ? Math.round(S.hits / S.shots * 100) : 0) + '%'], ['Chuỗi dài nhất', S.combo], ['Phát xa nhất', Math.round(S.far) + ' m']];
    if (survival()) rows.splice(1, 0, ['Sống sót', CG.clock(game.elapsed)], ['Rắn hạ được', S.snakes]);
    $('stats').innerHTML = rows.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
    refreshMenu();
    online.sync();
    audio.end();
    if (document.pointerLockElement) document.exitPointerLock();
    show('gameOver');
    drawHud();
    // Chặn cú bấm bắn cuối cùng lỡ trúng nút trên bảng kết quả.
    const btns = document.querySelectorAll('#gameOver button');
    btns.forEach((b) => { b.disabled = true; });
    setTimeout(() => btns.forEach((b) => { b.disabled = false; }), 700);
  });
  Object.assign(game, { start, pause, resume, shoot, finish, show, toMenu, damage, collect });

  // ---------- Điều khiển ----------
  const look = own(function (dx, dy, k) {
    const s = 0.0021 * settings.sens * (k || 1) * (camera.fov / FOV);
    player.yaw -= dx * s;
    player.pitch = clamp(player.pitch - dy * s, -1.3, 1.3);
    lookX += dx * s; lookY += dy * s;
  });
  // Trình duyệt trên Windows đôi khi báo một cú di chuột rất lớn dù tay chỉ nhích nhẹ, làm góc nhìn cắm xuống chân.
  // Bỏ cú nhảy đơn lẻ đó (và cú bật ngược lại ngay sau); vẩy chuột nhanh thật thì các cú sau vẫn được nhận.
  const mouse = { avg: 0, first: false, dx: 0, dy: 0 };
  function realMove(dx, dy) {
    const m = Math.hypot(dx, dy), first = mouse.first, back = dx * mouse.dx + dy * mouse.dy < 0;
    mouse.first = false;
    const jump = m > 150 && (m > 8 * mouse.avg || back);
    mouse.dx = jump ? dx : 0; mouse.dy = jump ? dy : 0;
    mouse.avg = lerp(mouse.avg, m, 0.3);
    return !jump && !(first && m > 40);
  }
  document.addEventListener('mousemove', (e) => {
    if (game.state !== 'playing' || isTouch || !realMove(e.movementX, e.movementY)) return;
    look(clamp(e.movementX, -400, 400), clamp(e.movementY, -400, 400));
  });
  canvas.addEventListener('mousedown', (e) => {
    if (game.state !== 'playing' || isTouch) return;
    if (document.pointerLockElement !== canvas) lock();
    if (e.button === 0) { fire.mouse = true; shoot(); }
    if (e.button === 2) zoomOn = true;
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 0) fire.mouse = false; if (e.button === 2) zoomOn = false; });
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('pointerlockchange', () => {
    const on = document.pointerLockElement === canvas;
    if (on && game.state !== 'playing') { document.exitPointerLock(); return; } // ván đã xong trước khi khóa được chuột
    if (on) { mouse.first = true; mouse.avg = 0; }
    if (!on && wasLocked) pause();
    wasLocked = on;
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.id === 'nameInput') { if (e.key === 'Enter' && !e.isComposing) begin(); return; } // đang gõ tên
    if (info.open) { if (e.code === 'Escape') info.close(); if (e.code !== 'KeyM') return; }
    if (e.code === 'KeyM' && !e.repeat) { settings.muted = !settings.muted; applySettings(); return; }
    if (game.state === 'paused' && e.code === 'KeyP' && !e.repeat) { resume(); return; }
    if (game.state !== 'playing') return;
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.repeat) return;
    if (e.code === 'KeyR') weapon.startReload();
    if (e.code === 'Space') jump();
    if (e.code === 'KeyP' || e.code === 'Escape') pause();
  });
  window.addEventListener('keyup', (e) => { delete keys[e.code]; });
  window.addEventListener('blur', () => { if (!isTouch) pause(); }); // điện thoại dùng visibilitychange, vì vào toàn màn hình có thể gây blur
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // Cảm ứng: góc trái dưới để đi, phần còn lại để xoay nhìn.
  canvas.addEventListener('touchstart', (e) => {
    if (game.state !== 'playing') return;
    e.preventDefault();
    for (const t of e.changedTouches) {
      const o = { id: t.identifier, x: t.clientX, y: t.clientY };
      if (!touch.move && t.clientX < innerWidth * 0.38 && t.clientY > innerHeight * 0.45) touch.move = o;
      else if (!touch.look) touch.look = o;
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (touch.move && t.identifier === touch.move.id) {
        touch.mx = clamp((t.clientX - touch.move.x) / 50, -1, 1);
        touch.my = clamp((t.clientY - touch.move.y) / 50, -1, 1);
      } else if (touch.look && t.identifier === touch.look.id) {
        look(t.clientX - touch.look.x, t.clientY - touch.look.y, 2.3);
        touch.look.x = t.clientX; touch.look.y = t.clientY;
      }
    }
  }, { passive: false });
  const touchEnd = (e) => {
    for (const t of e.changedTouches) {
      if (touch.move && t.identifier === touch.move.id) { touch.move = null; touch.mx = touch.my = 0; }
      if (touch.look && t.identifier === touch.look.id) touch.look = null;
    }
  };
  canvas.addEventListener('touchend', touchEnd);
  canvas.addEventListener('touchcancel', touchEnd);
  const press = (id, down) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); if (game.state === 'playing') down(); });
  // Nút bắn: giữ để bắn liên tục. Nút phải còn kéo được để xoay góc nhìn trong lúc bắn.
  function fireButton(id, side, drag) {
    const b = $(id);
    let pid = null, x = 0, y = 0;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (game.state !== 'playing' || pid !== null && fire[side]) return;
      pid = e.pointerId; x = e.clientX; y = e.clientY;
      try { b.setPointerCapture(pid); } catch (err) { /* con trỏ đã nhả */ }
      fire[side] = true;
      shoot();
    });
    b.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== pid || !fire[side]) return;
      look(e.clientX - x, e.clientY - y, 2.3);
      x = e.clientX; y = e.clientY;
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => b.addEventListener(n, (e) => { if (e.pointerId === pid) { fire[side] = false; pid = null; } }));
  }
  fireButton('fireBtn', 'right', true);
  fireButton('fireLeft', 'left', false);
  press('zoomBtn', () => { zoomOn = !zoomOn; });
  press('jumpBtn', jump);
  press('reloadBtn', () => weapon.startReload());
  $('exitBtn').addEventListener('click', leaveFull);

  document.querySelectorAll('.sky').forEach((el) => el.addEventListener('change', () => { settings.sky = el.value; applySettings(); applySky(); }));
  document.querySelectorAll('.leftfire').forEach((el) => el.addEventListener('change', () => { settings.leftFire = el.value; applySettings(); }));
  document.querySelectorAll('#modes button').forEach((b) => b.addEventListener('click', () => { game.mode = settings.mode = b.dataset.mode; applySettings(); refreshMenu(); }));
  document.querySelectorAll('.toMenu').forEach((b) => b.addEventListener('click', toMenu));
  $('nameInput').addEventListener('input', () => { $('nameHint').textContent = ''; });
  $('nameInput').addEventListener('change', () => { saveName(); online.sync(); });
  $('startBtn').addEventListener('click', begin);
  $('playAgain').addEventListener('click', start);
  $('restartBtn').addEventListener('click', start);
  $('resumeBtn').addEventListener('click', resume);
  $('muteBtn').addEventListener('click', () => { settings.muted = !settings.muted; applySettings(); $('muteBtn').blur(); });
  document.querySelectorAll('.sens').forEach((el) => el.addEventListener('input', () => { settings.sens = +el.value; applySettings(); }));
  document.querySelectorAll('.quality').forEach((el) => el.addEventListener('change', () => { settings.high = el.checked; resScale = 1; applySettings(); }));

  // ---------- Vòng lặp ----------
  function jump() { jumpT = 0.15; }
  function moveUp(dt, deep) {
    jumpT -= dt;
    if (player.y <= 0 && (jumpT > 0 || keys.Space)) {
      vy = JUMP * lerp(1, 0.6, deep); jumpT = 0; // dưới nước nhảy thấp hơn
      if (deep > 0.1) { fx.splash(player.x, player.z); audio.splash(player); } else audio.jump();
    } else if (player.y <= 0) return;
    vy -= GRAVITY * dt;
    player.y += vy * dt;
    if (player.y > 0) return;
    player.y = vy = 0;
    if (deep > 0.1) { fx.ripple(player.x, player.z, 2.4); audio.wade(player); } else audio.land();
  }
  function movePlayer(dt) {
    let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - touch.my;
    let s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + touch.mx;
    const l = Math.hypot(f, s);
    if (l > 1) { f /= l; s /= l; }
    const deep = clamp((world.WATER_Y - world.heightAt(player.x, player.z)) / WADE, 0, 1); // lội nước thì chậm lại
    const sp = lerp(5, 2.2, zoom) * lerp(1, 0.55, deep), sy = Math.sin(player.yaw), cy = Math.cos(player.yaw), k = Math.min(1, dt * 10);
    vx = lerp(vx, (-sy * f + cy * s) * sp, k);
    vz = lerp(vz, (-cy * f - sy * s) * sp, k);
    let x = player.x + vx * dt, z = player.z + vz * dt;
    const A = world.AREA, d = Math.hypot(x - A.x, z - A.z);
    if (d > A.r && vx * (x - A.x) + vz * (z - A.z) > 0.5) { if (!atEdge && toastT <= 0) toast('Hết khu vực săn'); atEdge = true; } else if (d < A.r - 2) atEdge = false;
    // Trượt dọc theo bụi, đá, hàng rào; hai lượt để xử lý chỗ các vật sát nhau.
    const pos = { x, z };
    for (let i = 0; i < 2; i++) { world.pushOut(pos); const ex = pos.x - A.x, ez = pos.z - A.z, e = Math.hypot(ex, ez); if (e > A.r) { pos.x = A.x + ex * A.r / e; pos.z = A.z + ez * A.r / e; } }
    if (world.pushOut({ x: pos.x, z: pos.z })) { vx = vz = 0; } // góc hẹp: đứng yên thay vì rung
    else { player.x = pos.x; player.z = pos.z; }
    moveUp(dt, deep);
    const go = Math.hypot(vx, vz) > 0.6 && player.y <= 0;
    if (deep > 0.1 && go && (wadeT -= dt) <= 0) { wadeT = 0.55; fx.ripple(player.x, player.z, 1.8); audio.wade(player); }
    return go;
  }

  const tick = own(function (dt) {
    let moving = false;
    if (game.state === 'playing') {
      game.elapsed += dt;
      if (!survival()) game.time -= dt;
      game.immune = Math.max(0, game.immune - dt);
      const L = 1 + Math.floor(game.elapsed / RULES.level);
      if (L > game.level) { game.level = L; if (!game.chickens.some((c) => c.type === 'boss' && c.alive)) toast('Cấp ' + L); }
      const s = Math.ceil(game.time);
      if (s <= 5 && s > 0 && s !== lastTick) audio.tick();
      lastTick = s;
      if (game.chain && (game.chainT -= dt) <= 0) game.chain = 0;
      game.frenzy = Math.max(0, game.frenzy - dt);
      game.slow = Math.max(0, game.slow - dt);
      moving = movePlayer(dt);
      if ((fire.mouse || fire.left || fire.right) && weapon.cd <= 0 && (weapon.ammo > 0 || game.frenzy > 0)) shoot();
      spawner(dt);
      const pace = game.slow > 0 ? 0.4 : 1;
      for (const c of game.chickens) if (!c.removed) c.update(dt * Math.min(pace, fog.pace(c, dt)));
      for (const p of game.pickups) if (!p.removed) p.update(dt);
      game.chickens = game.chickens.filter((c) => !c.removed);
      game.pickups = game.pickups.filter((p) => !p.removed);
    } else if (game.state === 'menu') {
      player.yaw = -0.1 + Math.sin(performance.now() * 0.00008) * 0.45;
    }

    if (game.state !== 'paused') {
      applySky();
      world.update(dt); fog.update(dt); game.faces.light(world.dark); fx.update(dt); audio.ambient(world.hour);
      zoom = lerp(zoom, zoomOn && game.state === 'playing' && !weapon.reloading ? 1 : 0, Math.min(1, dt * 11));
      weapon.update(dt, { zoom, moving, lookX, lookY, frenzy: game.frenzy > 0 });
      shake = Math.max(0, shake - dt * 2.4);
      if (toastT > 0 && (toastT -= dt) <= 0) $('toast').className = '';
    }
    lookX = lookY = 0;

    const fov = lerp(FOV, ZOOM_FOV, zoom);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    // Chỗ nước sâu thì nổi, đầu luôn ở trên mặt nước.
    camera.position.set(player.x, Math.max(world.heightAt(player.x, player.z), world.WATER_Y - WADE) + EYE + player.y + (moving ? Math.sin(weapon.bob) * 0.035 : 0), player.z);
    const j = shake * shake * 0.03;
    camera.rotation.set(player.pitch + rand(-j, j), player.yaw + rand(-j, j), rand(-j, j) * 0.6);
    camera.updateMatrixWorld();
    hud.cross.style.setProperty('--gap', 9 + weapon.kick * 12 + (moving ? 4 : 0) - zoom * 4 + 'px');
    if (game.state === 'playing') {
      drawHud();
      if (survival() ? game.hp <= 0 : game.time <= 0) finish();
    }
  });
  game.tick = tick;

  function render() {
    renderer.clear();
    renderer.render(scene, camera);
    if (game.state === 'playing' || game.state === 'paused') { renderer.clearDepth(); renderer.render(weapon.scene, weapon.camera); }
  }
  game.render = render;

  // Tự hạ độ phân giải nếu máy yếu.
  let slowAcc = 0, frames = 0;
  function adapt(raw) {
    if (game.state !== 'playing' || raw > 0.25) { slowAcc = frames = 0; return; }
    slowAcc += raw;
    if (++frames < 90) return;
    if (slowAcc / frames > 0.026 && resScale > 0.55) { resScale -= 0.15; resize(); }
    slowAcc = frames = 0;
  }

  // Dựng sẵn mô hình, shader và texture để không bị khựng khi chúng xuất hiện lần đầu.
  function warmUp() {
    const props = Object.keys(CG.TYPES).map((type, i) => {
      const m = CG.makeModel(type);
      m.root.position.set(i - 2, 2, -8);
      return m.root;
    });
    const snake = CG.makeSnake();
    snake.root.position.set(0, 2, -9);
    const face = game.faces.dummy();
    face.position.set(0, 2, -8);
    const mark = CG.makeTarget();
    mark.position.set(1, 2, -8);
    const star = fog.star();
    star.position.set(-1, 2, -8);
    props.push(snake.root, face, mark, star);
    fog.cloud(0, -9); fog.update(0.5);
    const eggs = Object.keys(CG.PICKUPS).map((k, i) => new CG.Pickup(game, k, { x: i - 1, z: -7 }));
    scene.add(...props);
    const hidden = [], culled = [];
    [scene, weapon.scene].forEach((s) => s.traverse((o) => {
      if (!o.visible) { hidden.push(o); o.visible = true; }
      if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } // vật ngoài khung nhìn cũng phải được dựng
    }));
    camera.position.set(0, world.heightAt(0, 0) + EYE, 0);
    camera.updateMatrixWorld();
    renderer.clear();
    renderer.render(scene, camera);
    renderer.render(weapon.scene, weapon.camera);
    hidden.forEach((o) => { o.visible = false; });
    culled.forEach((o) => { o.frustumCulled = true; });
    scene.remove(...props);
    eggs.forEach((e) => e.dispose());
    fog.reset();
  }

  // Chụp ảnh nhỏ của từng con vật cho trang hướng dẫn, mượn một góc của khung hình chính.
  let studio = null;
  function thumb(type) {
    if (!studio) {
      studio = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(30, 1, 0.1, 30) };
      const key = new THREE.DirectionalLight(0xffffff, 2.6);
      key.position.set(3, 5, 4);
      studio.scene.add(key, new THREE.HemisphereLight(0xffffff, 0xb8a878, 2.4));
    }
    const snake = type === 'snake', m = snake ? CG.makeSnake() : CG.makeModel(type), px = 88;
    if (snake) CG.poseSnake(m); else m.root.scale.setScalar(1);
    m.root.rotation.y = 0.75;
    studio.scene.add(m.root);
    studio.cam.position.set(0, 1.1, snake ? 4.6 : 3.4);
    studio.cam.lookAt(0, snake ? 0.55 : 0.66, 0);
    const pic = document.createElement('canvas'), n = Math.floor(px * renderer.getPixelRatio()), old = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    pic.width = pic.height = 176;
    renderer.setViewport(0, 0, px, px);
    renderer.setClearColor(0xdfe9c4, 1);
    renderer.clear();
    renderer.render(studio.scene, studio.cam);
    pic.getContext('2d').drawImage(canvas, 0, canvas.height - n, n, n, 0, 0, 176, 176);
    renderer.setClearColor(old, alpha);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    studio.scene.remove(m.root);
    return pic;
  }
  CG.createFaceTab(game.faces);
  const info = CG.createInfo(game, board, online, thumb);

  // Vẽ trước chữ và bóng đổ của HUD (gần như trong suốt, sau menu) vì lần vẽ đầu của trình duyệt khá chậm.
  function primeHud() {
    const box = hud.comboBar.parentNode, pops = ['', 'far', 'gold', 'hiss'].map((c) => {
      const e = document.createElement('div');
      e.className = 'pop ' + c; e.textContent = '+0123456789 bắn xa m xì…';
      e.style.cssText = 'left:50%;top:50%;animation-duration:9s';
      $('pops').appendChild(e);
      return e;
    });
    drawHud();
    hud.combo.textContent = '2 liên tiếp  ×1'; box.hidden = hud.boss.hidden = false;
    hud.power.textContent = '🔥 7s   🐌 6s 🛡️ × ✨';
    toast('Để ý bụi cây rung!'); hud.cross.classList.add('kill'); $('hurt').classList.add('on'); hud.timer.classList.add('low');
    hud.ammo.lastChild.classList.add('used');
    document.body.classList.add('prime');
    let done = false;
    return () => {
      if (done) return;
      done = true;
      pops.forEach((e) => e.remove());
      hud.combo.textContent = hud.power.textContent = ''; box.hidden = hud.boss.hidden = true;
      hud.cross.classList.remove('kill'); $('hurt').classList.remove('on'); hud.timer.classList.remove('low');
      hud.ammo.lastChild.classList.remove('used');
      document.body.classList.remove('prime');
    };
  }

  // Dòng ở màn hình chờ: card đang dùng, FPS và cách tăng FPS.
  const gpu = CG.readGpu(renderer.getContext()), windows = /Win/.test(navigator.platform || navigator.userAgent);
  let fpsT = 0, fpsN = 0;
  function gpuTip(fps, g, win) {
    const slow = { software: 'Trình duyệt đang tắt tăng tốc phần cứng nên game sẽ rất chậm.', integrated: win ? 'Máy có card rời?' : '' }[g.kind] || '';
    $('gpuTip').firstElementChild.textContent = (g.name ? `Đang chạy bằng ${g.name} · ${fps} FPS.` : `${fps} FPS.`) + (slow && ' ' + slow);
    $('gpuHelp').hidden = g.kind === 'discrete' && fps >= 50;
  }
  game.gpuTip = gpuTip;
  function countFps(raw) {
    if (isTouch || game.state !== 'menu' || raw > 5) { fpsT = fpsN = 0; return; }
    fpsT += raw; fpsN++;
    if (fpsT >= 1) { gpuTip(Math.round(fpsN / fpsT), gpu, windows); fpsT = fpsN = 0; }
  }

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000;
    last = now;
    if (game.manual) return; // dùng khi kiểm thử
    adapt(raw);
    countFps(raw);
    tick(clamp(raw, 0, 0.05));
    render();
  }

  $('nameInput').value = board.name;
  refreshMenu();
  online.sync();
  applySettings();
  show('menu');
  warmUp();
  const endPrime = primeHud();
  $('startBtn').addEventListener('click', endPrime);
  setTimeout(endPrime, 1500);
  requestAnimationFrame(frame);
  if (LIVE && !Reflect.deleteProperty(window, 'CG')) trapped = true; // trên trang công khai thì không để lộ game ra bảng F12
})();
