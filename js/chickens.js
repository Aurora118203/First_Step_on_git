// Các loại gà: hình dáng, hành vi (chui bụi, chạy, bay, bơi, trùm) và lúc trúng đạn.
(function () {
  'use strict';
  const CG = window.CG;
  const { part, merge, rand, pick } = CG;

  const TYPES = {
    white:   { name: 'Gà ta', about: 'Đi thong thả, hay dừng mổ thóc',      score: 10,  scale: 1.3,  speed: 3.4, body: 0xfff6e3, wing: 0xf0dcb8, tail: 0xf4e6cc },
    brown:   { name: 'Gà chạy bộ', about: 'Chạy rất nhanh từ bụi này sang bụi khác', score: 20,  scale: 1.2,  speed: 7.0, body: 0xb56a35, wing: 0x8a4a22, tail: 0x3b2a22 },
    flyer:   { name: 'Gà rừng', about: 'Bay cắt ngang trời',    score: 30,  scale: 1.25, speed: 9.5, body: 0xd9481f, wing: 0xf2a02c, tail: 0x146152 },
    swimmer: { name: 'Gà phao', about: 'Bơi qua hồ',    score: 25,  scale: 1.3,  speed: 3.0, body: 0xffe066, wing: 0xf7c52f, tail: 0xffd23f },
    gold:    { name: 'Gà vàng', about: 'Hiếm, rất nhanh, luôn rơi trứng thưởng',    score: 100, scale: 1.05, speed: 9.0, body: 0xffc21a, wing: 0xffdf6b, tail: 0xffa200, glow: 0x8a5200 },
    boss:    { name: 'Gà trùm', about: 'Bắn 8 phát, trúng vòng đỏ thì chỉ cần 4. Đừng để nó tới gần',    score: 300, scale: 4.2,  speed: 3.1, hp: 8, body: 0x4a2f63, wing: 0x7b3fa0, tail: 0xc2185b }
  };
  CG.TYPES = TYPES;

  let shapes = null;
  const glow = new THREE.Color();
  function buildShapes() {
    const ball = new THREE.SphereGeometry(1, 14, 10), cone = new THREE.ConeGeometry(1, 1, 7), cyl = new THREE.CylinderGeometry(1, 1, 1, 6);
    shapes = {};
    for (const key in TYPES) {
      const T = TYPES[key], boss = key === 'boss', red = 0xe02437, legC = 0xf59a23;
      const body = [
        part(ball, T.body, [0, 0.56, 0], [-0.15, 0, 0], [0.33, 0.32, 0.44]),
        part(ball, T.body, [0, 0.74, 0.25], [0.5, 0, 0], [0.2, 0.3, 0.2])
      ];
      for (let i = -2; i <= 2; i++) {
        body.push(part(ball, i % 2 ? T.wing : T.tail, [i * 0.07, 0.84 - Math.abs(i) * 0.05, -0.46], [-0.65, 0, -i * 0.22], [0.06, 0.29, 0.13]));
      }
      if (key === 'swimmer') {
        const ring = new THREE.TorusGeometry(0.46, 0.14, 8, 18);
        body.push(part(ring, 0xff5fa2, [0, 0.36, 0], [Math.PI / 2, 0, 0]));
        for (let i = 0; i < 6; i++) {
          const a = i * 1.047;
          body.push(part(ball, 0xffffff, [Math.cos(a) * 0.48, 0.42, Math.sin(a) * 0.48], null, [0.09, 0.1, 0.09]));
        }
      }
      const head = [
        part(ball, T.body, [0, 0.08, 0.03], null, [0.165, 0.175, 0.17]),
        part(cone, 0xffa51f, [0, 0.05, 0.25], [Math.PI / 2, 0, 0], [0.065, 0.17, 0.055]),
        part(ball, red, [0, -0.08, 0.17], null, [0.04, 0.08, 0.035])
      ];
      if (boss) { // vương miện
        head.push(part(new THREE.CylinderGeometry(0.13, 0.12, 0.08, 10), 0xffcf33, [0, 0.27, 0.02]));
        for (let i = 0; i < 6; i++) {
          const a = i * 1.047;
          head.push(part(cone, 0xffcf33, [Math.cos(a) * 0.11, 0.35, 0.02 + Math.sin(a) * 0.11], null, [0.035, 0.12, 0.035]));
        }
      } else {
        [[0.1, 0.24, 0.06], [0.02, 0.27, 0.07], [-0.07, 0.24, 0.055]].forEach(([z, y, s]) => head.push(part(ball, red, [0, y, z], null, [0.03, s, s])));
      }
      for (const s of [-1, 1]) {
        head.push(part(ball, 0xffffff, [s * 0.12, 0.12, 0.11], null, 0.06));
        head.push(part(ball, 0x141414, [s * 0.145, 0.125, 0.145], null, 0.034));
        if (boss) head.push(part(cyl, 0x1c1022, [s * 0.11, 0.2, 0.14], [0, 0, 1.57 + s * 0.45], [0.018, 0.13, 0.03]));
      }
      const wing = [
        part(ball, T.wing, [0.05, -0.1, -0.03], [0.25, 0, 0.12], [0.06, 0.2, 0.29]),
        part(ball, T.tail, [0.07, -0.15, -0.17], [0.4, 0, 0.12], [0.04, 0.13, 0.19])
      ];
      const leg = [
        part(cyl, legC, [0, -0.14, 0], null, [0.025, 0.28, 0.025]),
        ...[-0.5, 0, 0.5].map((a) => part(cyl, legC, [Math.sin(a) * 0.07, -0.28, Math.cos(a) * 0.07], [Math.PI / 2, 0, -a], [0.02, 0.15, 0.016]))
      ];
      shapes[key] = { body: merge(body), head: merge(head), wing: merge(wing), leg: merge(leg) };
    }
  }

  function makeModel(key) {
    if (!shapes) buildShapes();
    const S = shapes[key], T = TYPES[key];
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: T.glow || 0x000000 });
    const root = new THREE.Group(), tilt = new THREE.Group();
    root.add(tilt);
    const add = (geo, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      tilt.add(m);
      return m;
    };
    add(S.body, 0, 0, 0);
    const head = add(S.head, 0, 0.98, 0.3);
    const wingL = add(S.wing, 0.27, 0.68, 0), wingR = add(S.wing, -0.27, 0.68, 0);
    wingR.scale.x = -1;
    const legL = add(S.leg, 0.13, 0.3, 0), legR = add(S.leg, -0.13, 0.3, 0);
    root.scale.setScalar(T.scale);
    return { root, tilt, head, wingL, wingR, legL, legR, mat };
  }

  CG.makeModel = makeModel;

  // Điểm yếu của Gà trùm theo tọa độ thân gà (trái/phải, cao, trước/sau); n là hướng nhìn thấy được chỗ đó.
  const WEAK = [
    { at: [0, 1.17, 0.42], n: [0, 1], head: true }, // đầu
    { at: [0, 0.68, 0.42], n: [0, 1] },             // ngực
    { at: [0, 0.32, 0.3], n: [0, 1] },              // bụng
    { at: [0.36, 0.6, 0], n: [0.94, 0.34] },        // hai cánh
    { at: [-0.36, 0.6, 0], n: [-0.94, 0.34] },
    { at: [0, 0.95, -0.55], n: [0, -1] }            // đuôi
  ];
  let ringTex = null;
  CG.makeTarget = function () {
    if (!ringTex) {
      const c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = c.height = 128;
      [[62, '#fff4d0'], [54, '#e8182c'], [36, '#fff4d0'], [22, '#e8182c']].forEach(([r, f]) => { x.fillStyle = f; x.beginPath(); x.arc(64, 64, r, 0, 7); x.fill(); });
      ringTex = new THREE.CanvasTexture(c);
      ringTex.colorSpace = THREE.SRGBColorSpace;
    }
    return new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, fog: false, toneMapped: false, transparent: true, depthWrite: false }));
  };

  class Chicken {
    constructor(game, type, bush) {
      const T = TYPES[type];
      this.game = game; this.type = type; this.T = T; this.bush = bush;
      this.hp = this.maxHp = T.hp || 1;
      this.speed = T.speed * (1 + (Math.min(game.level, game.rules.topLevel) - 1) * 0.07) * rand(0.88, 1.12); // từ cấp topLevel thì không nhanh thêm
      this.m = makeModel(type);
      this.root = this.m.root;
      this.pos = this.root.position;
      this.vel = new THREE.Vector3();
      this.heading = 0; this.t = 0; this.phase = Math.random() * 9;
      this.alive = true; this.removed = false; this.flash = 0; this.flap = 0;
      this.shootable = false;
      this.root.visible = false;
      game.scene.add(this.root);
      const boss = type === 'boss', face = game.faces.sprite(boss ? 'boss' : 'chicken', boss ? 0.62 : 0.88);
      if (face) { // mặt bạn bè thay cho đầu gà, bắn trúng mặt cũng tính
        this.face = face;
        this.m.head.visible = false;
        this.m.tilt.add(face);
        this.facePos = new THREE.Vector3();
      }
      if (boss) {
        this.weak = null; // điểm yếu hiện tại
        this.weakPos = new THREE.Vector3(); this.weakR = 0;
        this.mark = CG.makeTarget();
        this.mark.visible = false; this.mark.renderOrder = 6; // vẽ sau sương mù
        game.scene.add(this.mark);
      }

      if (type === 'swimmer') this.startSwim();
      else {
        this.pos.set(bush.x, game.world.heightAt(bush.x, bush.z), bush.z);
        bush.busy = true; bush.shake = 1;
        this.state = 'rustle';
        this.wait = type === 'boss' ? 1.4 : rand(0.55, 0.95);
        game.audio.rustle(this.pos);
      }
    }

    get center() { return this._c = (this._c || new THREE.Vector3()).set(this.pos.x, this.pos.y + 0.66 * this.T.scale, this.pos.z); }
    get spots() { return this.face ? [this.center, this.facePos.set(this.pos.x, this.pos.y + 1.12 * this.T.scale, this.pos.z)] : [this.center]; }
    get radius() { return 0.5 * this.T.scale; }

    // Chỗ này trên thân có quay về phía người chơi và ở trên mặt nước không.
    weakSeen(w, side) {
      const p = this.game.player, s = Math.sin(this.heading), c = Math.cos(this.heading), dx = p.x - this.pos.x, dz = p.z - this.pos.z;
      return ((w.n[0] * c + w.n[1] * s) * dx + (w.n[1] * c - w.n[0] * s) * dz) / (Math.hypot(dx, dz) || 1) > side &&
        !(w.head && this.face) && this.pos.y + w.at[1] * this.T.scale > this.game.world.WATER_Y + 0.3;
    }
    // Đổi điểm yếu sang chỗ khác mà người chơi đang nhìn thấy.
    moveWeak() {
      const ok = WEAK.filter((w) => w !== this.weak && this.weakSeen(w, 0));
      if (ok.length) this.weak = pick(ok);
      this.placeWeak();
    }
    placeWeak() {
      const w = this.weak, on = !!w && this.shootable && this.root.visible;
      this.mark.visible = on;
      if (!on) return;
      const S = this.root.scale.x, s = Math.sin(this.heading), c = Math.cos(this.heading), cam = this.game.camera.position, v = this.weakPos;
      v.set(this.pos.x + (w.at[0] * c + w.at[2] * s) * S, this.pos.y + w.at[1] * S, this.pos.z + (w.at[2] * c - w.at[0] * s) * S);
      const d = v.distanceTo(cam);
      this.weakR = 0.6 * CG.clamp(d / 28, 1, 1.6); // ở xa thì to hơn một chút để còn thấy
      // Vẽ gần camera hơn trên cùng đường ngắm để thân gà không che mất, kích thước trên màn hình không đổi.
      const k = 1 - Math.min(2.4, d * 0.5) / d;
      this.mark.position.copy(v).sub(cam).multiplyScalar(k).add(cam);
      this.mark.scale.setScalar(this.weakR * 2 * k * (1 + Math.sin(this.t * 7) * 0.08));
    }

    startSwim() {
      const L = this.game.world.LAKE, a = Math.random() * Math.PI * 2, b = a + Math.PI + rand(-0.7, 0.7), r = L.r - 3.5;
      this.pos.set(L.x + Math.cos(a) * r, this.game.world.WATER_Y, L.z + Math.sin(a) * r);
      this.target = { x: L.x + Math.cos(b) * r, z: L.z + Math.sin(b) * r };
      this.state = 'swim';
      this.root.visible = this.shootable = true;
      this.grow = 0;
      this.game.audio.cluck(this.pos);
    }

    // Chọn bụi khác để chạy tới, tránh băng qua hồ và thân cây.
    chooseTarget() {
      const { world } = this.game, { LAKE, bushes, hard } = world, p = this.pos;
      const ok = bushes.filter((b) => {
        const d = Math.hypot(b.x - p.x, b.z - p.z);
        return b !== this.bush && d > 7 && d < 34 &&
          CG.segDist(p.x, p.z, b.x, b.z, LAKE.x, LAKE.z) > LAKE.r + 4 &&
          CG.segDist(p.x, p.z, b.x, b.z, this.game.player.x, this.game.player.z) > 4 &&
          !hard.some((t) => CG.segDist(p.x, p.z, b.x, b.z, t.x, t.z) < t.r + 0.5);
      });
      this.targetBush = ok.length ? pick(ok) : this.bush;
      this.target = this.targetBush;
    }

    popOut() {
      const g = this.game, k = this.type;
      this.bush.shake = 1; this.bush.busy = false;
      this.root.visible = this.shootable = true;
      g.fx.leaves(this.pos, k === 'boss' ? 40 : 14);
      this.grow = 0;
      if (k === 'flyer') {
        // Bay cắt ngang tầm nhìn, hơi chếch ra xa hoặc lại gần.
        const ax = this.pos.x - g.player.x, az = this.pos.z - g.player.z, d = Math.hypot(ax, az), side = Math.random() < 0.5 ? 1 : -1;
        const out = d > 38 ? rand(-0.55, 0) : rand(-0.1, 0.5);
        const vx = -az / d * side + ax / d * out, vz = ax / d * side + az / d * out, l = Math.hypot(vx, vz);
        this.vel.set(vx / l * this.speed, rand(6.5, 9), vz / l * this.speed);
        this.state = 'fly';
      } else if (k === 'boss') {
        this.state = 'stalk';
        this.vel.y = 0;
      } else {
        this.chooseTarget();
        this.vel.set(0, 6.5, 0);
        this.state = 'pop';
      }
      if (k === 'boss') g.audio.bossCrow(this.pos);
      else if (k === 'gold') g.audio.twinkle(this.pos);
      else g.audio.cluck(this.pos);
    }

    moveToward(tx, tz, speed, dt) {
      const dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz) || 1;
      const want = Math.atan2(dx, dz) + Math.sin(this.t * 1.9 + this.phase) * Math.min(0.35, d * 0.02);
      this.heading += CG.wrapAngle(want - this.heading) * Math.min(1, dt * 9);
      const step = Math.min(speed * dt, d);
      this.pos.x += dx / d * step;
      this.pos.z += dz / d * step;
      return d;
    }

    update(dt) {
      const g = this.game, W = g.world, m = this.m;
      this.t += dt;
      if (this.grow !== undefined && this.grow < 1) {
        this.grow = Math.min(1, this.grow + dt * 5);
        this.root.scale.setScalar(this.T.scale * (0.35 + 0.65 * this.grow));
      }
      // Ban đêm gà hửng sáng nhẹ theo màu lông để vẫn nhìn ra ở xa; trúng đạn thì lóe đỏ.
      this.flash = Math.max(0, this.flash - dt * 6);
      m.mat.emissive.set(this.T.body).multiplyScalar(W.dark * 0.16);
      if (this.T.glow) m.mat.emissive.add(glow.set(this.T.glow));
      m.mat.emissive.r += this.flash; m.mat.emissive.g += this.flash * 0.5; m.mat.emissive.b += this.flash * 0.5;
      let gait = 0, headDip = 0, bob = 0;
      this.flap = Math.max(0, this.flap - dt * 2);

      switch (this.state) {
        case 'rustle':
          this.bush.shake = Math.max(this.bush.shake, 0.75);
          if (this.t > this.wait) this.popOut();
          return;

        case 'pop': {
          this.flap = 1;
          this.vel.y -= 17 * dt;
          this.pos.y += this.vel.y * dt;
          this.moveToward(this.target.x, this.target.z, this.speed * 0.9, dt);
          const y = W.heightAt(this.pos.x, this.pos.z);
          if (this.pos.y <= y) { this.pos.y = y; this.state = 'run'; this.nextPeck = this.t + rand(0.5, 2.2); }
          break;
        }

        case 'run': {
          const d = this.moveToward(this.target.x, this.target.z, this.speed, dt);
          gait = this.speed;
          bob = Math.abs(Math.sin(this.t * this.speed * 2.6)) * 0.13;
          this.pos.y = W.heightAt(this.pos.x, this.pos.z) + bob;
          if (this.type !== 'gold' && this.t > this.nextPeck && d > 4) {
            this.state = 'peck'; this.until = this.t + rand(0.7, 1.9);
          }
          if (d < 0.7) { // chui trốn vào bụi
            if (this.targetBush) this.targetBush.shake = 0.8;
            g.audio.rustle(this.pos, 0.5);
            this.dispose();
            return;
          }
          break;
        }

        case 'peck':
          headDip = Math.max(0, Math.sin(this.t * 9)) * 1.15;
          this.pos.y = W.heightAt(this.pos.x, this.pos.z);
          if (this.t > this.until) { this.state = 'run'; this.nextPeck = this.t + rand(1.4, 4); }
          break;

        case 'fly': {
          this.flap = 1;
          this.vel.y -= 4.6 * dt;
          this.pos.addScaledVector(this.vel, dt);
          this.heading = Math.atan2(this.vel.x, this.vel.z);
          const y = W.heightAt(this.pos.x, this.pos.z), wet = W.isWater(this.pos.x, this.pos.z);
          if (wet && this.pos.y < W.WATER_Y + 2.2 && this.vel.y < 0) this.vel.y = 5; // không đáp xuống hồ
          else if (this.pos.y <= y && this.vel.y < 0) {
            this.pos.y = y; this.bush = null;
            this.chooseTarget();
            if (!this.target) { this.dispose(); return; }
            this.state = 'run'; this.nextPeck = this.t + 2;
          }
          if (Math.hypot(this.pos.x, this.pos.z) > 105) { this.dispose(); return; }
          break;
        }

        case 'swim': {
          const d = this.moveToward(this.target.x, this.target.z, this.speed, dt);
          this.pos.y = W.WATER_Y - 0.42 + Math.sin(this.t * 2.4 + this.phase) * 0.07;
          m.tilt.rotation.z = Math.sin(this.t * 1.9) * 0.09;
          if (Math.random() < dt * 3) g.fx.ripple(this.pos.x, this.pos.z, 0.9);
          if (d < 0.6) { this.dispose(); return; }
          break;
        }

        case 'stalk': {
          const p = g.player, d0 = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
          // Đi vòng nếu hồ chắn giữa trùm và người chơi.
          let tx = p.x, tz = p.z;
          const L = W.LAKE;
          if (!W.isWater(tx, tz) && CG.segDist(this.pos.x, this.pos.z, tx, tz, L.x, L.z) < L.r + 5 && Math.hypot(tx - L.x, tz - L.z) > L.r + 5) { // người chơi lội xuống hồ thì trùm cũng lội theo
            const a0 = Math.atan2(this.pos.z - L.z, this.pos.x - L.x), a1 = Math.atan2(p.z - L.z, p.x - L.x);
            const a = a0 + Math.sign(CG.wrapAngle(a1 - a0) || 1) * 0.4;
            tx = L.x + Math.cos(a) * (L.r + 8); tz = L.z + Math.sin(a) * (L.r + 8);
          }
          this.moveToward(tx, tz, this.speed, dt);
          gait = 2.6;
          bob = Math.abs(Math.sin(this.t * 5.2)) * 0.35;
          this.pos.y = W.heightAt(this.pos.x, this.pos.z) + bob;
          const step = Math.floor(this.t * 5.2 / Math.PI);
          if (step !== this.lastStep) { this.lastStep = step; g.bossStep(this, d0); }
          if (d0 < 5.5) { g.bossReached(this); return; }
          break;
        }

        case 'dead': {
          this.vel.y -= 19 * dt;
          this.pos.addScaledVector(this.vel, dt);
          m.tilt.rotation.x += this.spin * dt;
          this.flap = 1;
          const wet = W.isWater(this.pos.x, this.pos.z), y = wet ? W.WATER_Y - 0.2 : W.heightAt(this.pos.x, this.pos.z);
          if (this.pos.y < y && this.vel.y < 0) {
            this.pos.y = y;
            if (wet && !this.splashed) { this.splashed = true; g.fx.splash(this.pos.x, this.pos.z); g.audio.splash(this.pos); }
            else if (!wet) g.fx.dust(this.pos, 4);
            this.vel.set(this.vel.x * 0.35, wet ? 0 : -this.vel.y * 0.32, this.vel.z * 0.35);
            this.spin *= 0.35;
          }
          const k = CG.clamp((1.7 - this.deadT) / 0.35, 0, 1);
          this.deadT += dt;
          this.root.scale.setScalar(this.T.scale * Math.max(0.001, k));
          if (k <= 0) { this.dispose(); return; }
          break;
        }
      }

      // Hoạt cảnh chân, cánh, đầu.
      const s = Math.sin(this.t * gait * 2.6);
      m.legL.rotation.x = gait ? s * 0.85 : 0;
      m.legR.rotation.x = gait ? -s * 0.85 : 0;
      const f = this.flap > 0 ? Math.sin(this.t * 30 + this.phase) * 1.0 * this.flap + 0.75 * this.flap : 0;
      m.wingL.rotation.z = f; m.wingR.rotation.z = -f;
      m.head.rotation.x = headDip;
      m.head.position.set(0, 0.98 - headDip * 0.36, 0.3 + headDip * 0.2 + (gait ? Math.sin(this.t * gait * 5.2) * 0.04 : 0));
      if (this.face) this.face.position.set(0, m.head.position.y + 0.14, m.head.position.z);
      if (this.state !== 'dead') m.tilt.rotation.x = headDip * 0.3 + (gait > 5 ? 0.14 : 0);
      this.root.rotation.y = this.heading;
      if (this.mark) { if (!this.weak || !this.weakSeen(this.weak, -0.5)) this.moveWeak(); else this.placeWeak(); }
    }

    // Trả về true nếu gà gục.
    hit(dir, dmg) {
      this.hp -= dmg;
      if (this.hp > 0) {
        this.flash = 1; this.flap = 1;
        this.pos.x += dir.x * 1.2; this.pos.z += dir.z * 1.2;
        return false;
      }
      this.alive = this.shootable = false;
      if (this.bush) this.bush.busy = false;
      if (this.mark) this.mark.visible = false;
      this.state = 'dead';
      this.deadT = 0;
      this.spin = -rand(9, 14);
      this.vel.set(dir.x * 7, this.type === 'boss' ? 9 : 6.5, dir.z * 7);
      return true;
    }

    // Tiếng súng gần làm gà giật mình bỏ chạy.
    scare() {
      if (this.state === 'peck') { this.state = 'run'; this.nextPeck = this.t + rand(2, 4); this.flap = 1; }
    }

    dispose() {
      this.removed = true;
      this.alive = this.shootable = false;
      if (this.bush) this.bush.busy = false;
      this.game.scene.remove(this.root);
      this.m.mat.dispose();
      if (this.mark) { this.game.scene.remove(this.mark); this.mark.material.dispose(); }
    }
  }
  CG.Chicken = Chicken;

  // Trứng thưởng bay lên từ con gà vừa hạ; bắn trúng để nhận.
  const PICKUPS = {
    time:   { icon: '⏱️', color: 0x64d2ff, text: '+6 giây' },
    frenzy: { icon: '🔥', color: 0xff7043, text: 'Đạn vô hạn!' },
    slow:   { icon: '🐌', color: 0xb388ff, text: 'Gà chậm lại!' },
    fog:    { icon: '🌫️', color: 0xb07be0, text: 'Sương mù! Con vật ở gần bị choáng' },
    // Chỉ có ở chế độ Sinh tồn
    heart:  { icon: '❤️', color: 0xff4d6d, text: '+1 máu' },
    shield: { icon: '🛡️', color: 0x4da3ff, text: 'Khiên: đỡ 1 lần cắn' },
    immune: { icon: '✨', color: 0xffe066, text: 'Miễn thương!' }
  };
  CG.PICKUPS = PICKUPS;
  const icons = {};
  function iconTexture(k) {
    if (icons[k]) return icons[k];
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    x.font = '92px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(PICKUPS[k].icon, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return (icons[k] = t);
  }

  let eggGeo = null;
  class Pickup {
    constructor(game, kind, pos) {
      this.game = game; this.kind = kind; this.P = PICKUPS[kind];
      this.t = 0; this.removed = false; this.shootable = true; this.radius = 0.75;
      if (!eggGeo) { eggGeo = new THREE.SphereGeometry(0.42, 16, 12); eggGeo.scale(1, 1.3, 1); }
      this.root = new THREE.Group();
      this.egg = new THREE.Mesh(eggGeo, new THREE.MeshLambertMaterial({ color: this.P.color, emissive: this.P.color, emissiveIntensity: 0.45 }));
      this.icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(kind), fog: false, depthWrite: false }));
      this.icon.position.y = 1.15; this.icon.renderOrder = 6;
      this.root.add(this.egg, this.icon);
      this.y0 = Math.max(game.world.heightAt(pos.x, pos.z), game.world.WATER_Y) + 1;
      this.root.position.set(pos.x, this.y0, pos.z);
      game.scene.add(this.root);
    }
    get center() { return this.root.position; }
    update(dt) {
      this.t += dt;
      const rise = CG.smooth(0, 1, this.t);
      this.root.position.y = this.y0 + rise * 1.5 + Math.sin(this.t * 2.5) * 0.18;
      this.egg.rotation.y += dt * 2;
      const blink = this.t > 6 && Math.sin(this.t * 22) < 0;
      this.root.visible = !blink;
      // Giữ kích thước nhìn thấy được khi ở xa.
      const d = this.root.position.distanceTo(this.game.camera.position);
      this.root.scale.setScalar(Math.min(1, this.t * 4) * CG.clamp(d / 28, 1, 2));
      this.radius = 0.75 * CG.clamp(d / 28, 1, 2);
      if (this.t > 8) this.dispose();
    }
    dispose() {
      this.removed = true; this.shootable = false;
      this.game.scene.remove(this.root);
      this.egg.material.dispose(); this.icon.material.dispose();
    }
  }
  CG.Pickup = Pickup;
})();
