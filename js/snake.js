// Rắn trong bụi (chế độ Sinh tồn): xì xì báo trước, trườn tới người chơi, ngóc đầu rồi lao vào cắn.
(function () {
  'use strict';
  const CG = window.CG, { part, merge, clamp, lerp, rand } = CG;

  const SEGS = 17, GAP = 0.24, STRIKE_AT = 3.4;
  CG.SNAKE = { name: 'Rắn', score: 40, body: 0xd8342b, wing: 0xffd23f, tail: 0x2a1a1a };

  let shapes = null;
  const o = new THREE.Object3D();
  function makeSnake() {
    if (!shapes) {
      const ball = new THREE.SphereGeometry(1, 12, 9), cone = new THREE.ConeGeometry(1, 1, 6), T = CG.SNAKE;
      const parts = [
        part(ball, T.body, [0, 0.02, 0.08], null, [0.2, 0.14, 0.3]),
        part(ball, T.wing, [0, -0.06, 0.1], null, [0.17, 0.08, 0.26]),
        part(ball, T.body, [0, -0.2, -0.12], [0.35, 0, 0], [0.34, 0.36, 0.09]), // mang bạnh
        part(ball, T.wing, [0, -0.22, -0.07], [0.35, 0, 0], [0.2, 0.28, 0.07]),
        part(ball, 0xff2f5f, [0, -0.05, 0.46], null, [0.025, 0.012, 0.16])
      ];
      for (const s of [-1, 1]) {
        parts.push(part(ball, 0xf6ff6a, [s * 0.13, 0.09, 0.2], null, 0.065));
        parts.push(part(ball, 0x101010, [s * 0.155, 0.095, 0.235], null, [0.02, 0.05, 0.035]));
        parts.push(part(cone, 0xffffff, [s * 0.07, -0.13, 0.3], [Math.PI, 0, 0], [0.022, 0.12, 0.022]));
        parts.push(part(ball, 0xff2f5f, [s * 0.03, -0.05, 0.62], [0, s * 0.5, 0], [0.016, 0.01, 0.06]));
      }
      shapes = { head: merge(parts), seg: ball };
    }
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const bodyMat = new THREE.MeshLambertMaterial();
    const root = new THREE.Group(), head = new THREE.Mesh(shapes.head, mat), body = new THREE.InstancedMesh(shapes.seg, bodyMat, SEGS), c = new THREE.Color();
    for (let i = 0; i < SEGS; i++) {
      body.setMatrixAt(i, o.matrix.identity());
      body.setColorAt(i, c.set([CG.SNAKE.body, CG.SNAKE.body, CG.SNAKE.wing, CG.SNAKE.tail][i % 4]));
    }
    body.frustumCulled = false;
    head.castShadow = body.castShadow = true;
    head.scale.setScalar(1.3);
    root.add(head, body);
    return { root, head, body, mats: [mat, bodyMat] };
  }
  CG.makeSnake = makeSnake;
  // Dáng cuộn tròn ngóc đầu cho ảnh minh họa.
  CG.poseSnake = (m) => {
    m.head.position.set(0, 1.12, 0.12);
    for (let i = 0; i < SEGS; i++) {
      const up = Math.max(0, 1 - i / 6), a = i * 0.44, r = 0.5, w = 0.21 * (1 - Math.max(0, i - 10) * 0.09);
      o.position.set(Math.sin(a) * r * (1 - up), 0.14 + up * 0.86, Math.cos(a) * r * (1 - up));
      o.scale.set(w, w, w);
      o.updateMatrix();
      m.body.setMatrixAt(i, o.matrix);
    }
  };

  // Dùng chung giao diện với Chicken (alive, shootable, center, hit, update...) để nằm chung một danh sách.
  class Snake {
    constructor(game, bush) {
      this.game = game; this.bush = bush; this.type = 'snake'; this.T = CG.SNAKE;
      this.hp = this.maxHp = 1; this.radius = 0.62;
      this.speed = game.snakeSpeed() * rand(0.92, 1.08);
      this.m = makeSnake();
      this.pos = this.m.head.position;
      this.center = this.pos;
      this.spots = [this.pos, new THREE.Vector3()]; // bắn trúng đầu hoặc giữa thân đều tính
      this.y = 0.5; this.t = 0; this.phase = Math.random() * 9; this.hissT = 0; this.k = 1;
      this.alive = true; this.removed = false; this.shootable = false;
      this.pos.set(bush.x, this.ground(bush.x, bush.z), bush.z);
      this.heading = Math.atan2(game.player.x - bush.x, game.player.z - bush.z);
      this.segs = Array.from({ length: SEGS }, () => ({ x: bush.x, z: bush.z, y: 0, vy: 0 }));
      this.m.root.visible = false;
      this.face = game.faces.sprite('snake', 1.25);
      if (this.face) { this.m.head.visible = false; this.m.root.add(this.face); }
      game.scene.add(this.m.root);
      bush.busy = true; bush.shake = 1;
      this.state = 'rustle';
      this.wait = Math.max(0.6, 1.15 - game.elapsed * 0.004);
      game.audio.rustle(this.pos, 0.6);
      game.snakeHiss(this);
    }

    ground(x, z) { const W = this.game.world; return Math.max(W.heightAt(x, z), W.WATER_Y); }
    dist() { return Math.hypot(this.game.player.x - this.pos.x, this.game.player.z - this.pos.z); }

    update(dt) {
      const g = this.game, p = g.player;
      this.t += dt;
      if (this.state === 'rustle') {
        this.bush.shake = Math.max(this.bush.shake, 0.8);
        if (this.t < this.wait) return;
        this.bush.busy = false;
        this.m.root.visible = this.shootable = true;
        this.state = 'slither';
        g.fx.leaves(this.pos, 16);
      }
      let raise = 0.95;
      if (this.state === 'dead') { this.die(dt); return; }
      const d = this.dist(), aim = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);

      if (this.state === 'slither') {
        const sway = Math.sin(this.t * 7 + this.phase) * 0.75 * CG.smooth(2.5, 9, d);
        this.heading += CG.wrapAngle(aim + sway - this.heading) * Math.min(1, dt * 10);
        this.pos.x += Math.sin(this.heading) * this.speed * dt;
        this.pos.z += Math.cos(this.heading) * this.speed * dt;
        g.world.goRound(this.pos);
        if (g.world.isWater(this.pos.x, this.pos.z) && Math.random() < dt * 5) g.fx.ripple(this.pos.x, this.pos.z, 0.8);
        if ((this.hissT -= dt) <= 0) { this.hissT = 1.1; g.audio.hiss(this.pos, 0.6); }
        if (d < STRIKE_AT) { this.state = 'coil'; this.until = this.t + 0.42; g.audio.hiss(this.pos, 1); }
      } else if (this.state === 'coil') { // ngóc đầu: cơ hội cuối để bắn
        raise = 1.4;
        this.heading += CG.wrapAngle(aim - this.heading) * Math.min(1, dt * 14);
        if (d > STRIKE_AT + 1.6) this.state = 'slither';
        else if (this.t > this.until) this.state = 'strike';
      } else if (this.state === 'strike') {
        raise = 1.5;
        const step = Math.min(17 * dt, Math.max(0, d - 0.7));
        this.pos.x += Math.sin(aim) * step;
        this.pos.z += Math.cos(aim) * step;
        this.heading = aim;
        if (d < 1.1) { g.snakeBite(this); this.dispose(); return; }
      }

      this.y = lerp(this.y, raise, Math.min(1, dt * 11));
      this.pos.y = this.ground(this.pos.x, this.pos.z) + this.y + (this.state === 'slither' ? Math.sin(this.t * 9) * 0.03 : 0);
      this.m.head.rotation.set(0, this.heading, 0);

      // Mỗi đốt bám theo đốt trước nên thân uốn đúng đường đầu đã đi.
      let ax = this.pos.x - Math.sin(this.heading) * 0.12, az = this.pos.z - Math.cos(this.heading) * 0.12;
      this.segs.forEach((s, i) => {
        const dx = s.x - ax, dz = s.z - az, l = Math.hypot(dx, dz), gap = i < 4 ? GAP * 0.6 : GAP;
        if (l > gap) { s.x = ax + dx / l * gap; s.z = az + dz / l * gap; }
        s.y = this.ground(s.x, s.z) + 0.34 + Math.sin(this.t * 6 - i * 0.7) * 0.07 + Math.max(0, this.y - 0.34) * Math.pow(1 - Math.min(1, i / 5), 1.4);
        ax = s.x; az = s.z;
      });
      const mid = this.segs[7];
      this.spots[1].set(mid.x, mid.y + 0.1, mid.z);
      this.draw();
    }

    draw() {
      const { body, mats } = this.m, dark = this.game.world.dark;
      this.segs.forEach((s, i) => {
        const r = 0.27 * (i < 3 ? 0.75 + i * 0.09 : 1 - Math.max(0, i - 8) * 0.085) * this.k;
        o.position.set(s.x, s.y, s.z);
        o.scale.set(r, r * 0.9, r);
        o.updateMatrix();
        body.setMatrixAt(i, o.matrix);
      });
      body.instanceMatrix.needsUpdate = true;
      if (this.face) { this.face.position.copy(this.pos); if (this.k < 1) this.face.scale.set(1.25 * this.k, 1.5625 * this.k, 1); }
      mats.forEach((m) => m.emissive.setRGB(0.5, 0.16, 0.06).multiplyScalar(0.1 + dark * 0.14)); // đêm vẫn nhìn ra
    }

    die(dt) {
      this.deadT += dt;
      this.k = clamp((1.1 - this.deadT) / 0.4, 0.001, 1);
      this.m.head.scale.setScalar(this.k * 1.3);
      this.m.head.rotation.x -= dt * 11;
      const fall = (q, y) => { q.vy -= 19 * dt; y += q.vy * dt; const f = this.ground(q.x, q.z) + 0.1; if (y < f) { q.vy *= -0.3; return f; } return y; };
      this.v.x = this.pos.x; this.v.z = this.pos.z;
      this.pos.y = fall(this.v, this.pos.y);
      this.pos.x += this.dx * dt * 3; this.pos.z += this.dz * dt * 3;
      this.segs.forEach((s) => { s.y = fall(s, s.y); });
      this.draw();
      if (this.deadT > 1.1) this.dispose();
    }

    hit(dir) {
      this.alive = this.shootable = false;
      this.state = 'dead'; this.deadT = 0;
      this.dx = dir.x; this.dz = dir.z;
      this.v = { x: 0, z: 0, vy: 6 };
      this.segs.forEach((s, i) => { s.vy = rand(2, 5.5) * (1 - i / SEGS * 0.6); });
      return true;
    }
    scare() { /* rắn không sợ tiếng súng */ }

    dispose() {
      if (this.removed) return;
      this.removed = true;
      this.alive = this.shootable = false;
      this.bush.busy = false;
      this.game.scene.remove(this.m.root);
      this.m.body.dispose();
      this.m.mats.forEach((m) => m.dispose());
    }
  }
  CG.Snake = Snake;
})();
