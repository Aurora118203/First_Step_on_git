// Hiệu ứng: lông gà, lá, bụi, nước bắn, vệt đạn.
(function () {
  'use strict';
  const CG = window.CG, { rand, pick } = CG;

  class Pool {
    constructor(scene, geo, mat, n) {
      this.mesh = new THREE.InstancedMesh(geo, mat, n);
      this.mesh.frustumCulled = false;
      this.items = Array.from({ length: n }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3() }));
      this.next = 0;
      this.o = new THREE.Object3D();
      this.c = new THREE.Color();
      this.o.scale.setScalar(0);
      this.o.updateMatrix();
      for (let i = 0; i < n; i++) { this.mesh.setMatrixAt(i, this.o.matrix); this.mesh.setColorAt(i, this.c.set(0xffffff)); }
      scene.add(this.mesh);
    }
    emit(pos, vel, color, size, life, grav, drag) {
      const i = this.next, q = this.items[i];
      this.next = (i + 1) % this.items.length;
      q.p.copy(pos); q.v.copy(vel);
      q.r.set(rand(0, 6), rand(0, 6), rand(0, 6));
      q.w.set(rand(-7, 7), rand(-7, 7), rand(-7, 7));
      Object.assign(q, { size, life, max: life, grav, drag });
      this.mesh.setColorAt(i, this.c.set(color));
      this.mesh.instanceColor.needsUpdate = true;
    }
    update(dt) {
      this.items.forEach((q, i) => {
        if (q.life <= 0) return;
        q.life -= dt;
        q.v.y -= q.grav * dt;
        q.v.multiplyScalar(Math.exp(-q.drag * dt));
        q.p.addScaledVector(q.v, dt);
        q.r.x += q.w.x * dt; q.r.y += q.w.y * dt; q.r.z += q.w.z * dt;
        this.o.position.copy(q.p);
        this.o.rotation.copy(q.r);
        this.o.scale.setScalar(q.life > 0 ? q.size * Math.min(1, q.life / q.max * 2.5) : 0);
        this.o.updateMatrix();
        this.mesh.setMatrixAt(i, this.o.matrix);
      });
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  CG.createEffects = function (scene, world) {
    const leaf = new THREE.PlaneGeometry(0.16, 0.42), v = new THREE.Vector3(), p = new THREE.Vector3();
    const flat = new Pool(scene, leaf, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x333333 }), 420);
    const bits = new Pool(scene, new THREE.IcosahedronGeometry(0.12, 0), new THREE.MeshLambertMaterial({ emissive: 0x222222 }), 220);

    const tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 4);
    tracerGeo.rotateX(Math.PI / 2);
    const tracers = Array.from({ length: 24 }, () => {
      const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.visible = false; scene.add(m);
      return m;
    });
    const ringGeo = new THREE.RingGeometry(0.82, 1, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const rings = Array.from({ length: 16 }, () => {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false; m.userData.t = 1; scene.add(m);
      return m;
    });
    let ti = 0, ri = 0;

    const fx = {
      feathers(pos, colors, n) {
        for (let i = 0; i < n; i++) {
          v.set(rand(-1, 1), rand(-0.2, 1.2), rand(-1, 1)).multiplyScalar(rand(3, 8));
          flat.emit(pos, v, pick(colors), rand(0.7, 1.5), rand(1, 2.2), 2.6, 2.4);
        }
      },
      leaves(pos, n) {
        for (let i = 0; i < n; i++) {
          p.set(pos.x + rand(-0.8, 0.8), pos.y + rand(0.5, 1.4), pos.z + rand(-0.8, 0.8));
          v.set(rand(-3, 3), rand(2, 6), rand(-3, 3));
          flat.emit(p, v, pick([0x5b8e3a, 0x7da043, 0x3f6f2f]), rand(0.5, 0.9), rand(0.7, 1.4), 7, 1.4);
        }
      },
      dust(pos, n, color) {
        for (let i = 0; i < n; i++) {
          v.set(rand(-1.6, 1.6), rand(1, 4), rand(-1.6, 1.6));
          bits.emit(pos, v, color || pick([0xa8915c, 0x8c7a4a, 0x7c9a45]), rand(0.5, 1.4), rand(0.35, 0.8), 9, 1.5);
        }
      },
      splash(x, z) {
        p.set(x, world.WATER_Y, z);
        for (let i = 0; i < 14; i++) {
          v.set(rand(-1.8, 1.8), rand(3, 7.5), rand(-1.8, 1.8));
          bits.emit(p, v, 0xd8f1ff, rand(0.5, 1.2), rand(0.5, 0.9), 13, 0.5);
        }
        fx.ripple(x, z, 2.6);
      },
      ripple(x, z, size) {
        const r = rings[ri = (ri + 1) % rings.length];
        r.position.set(x, world.WATER_Y + 0.04, z);
        r.userData = { t: 0, size };
        r.visible = true;
      },
      tracer(from, to) {
        const m = tracers[ti = (ti + 1) % tracers.length];
        m.position.copy(from).lerp(to, 0.5);
        m.lookAt(to);
        m.scale.set(1, 1, from.distanceTo(to));
        m.material.opacity = 0.75;
        m.visible = true;
      },
      update(dt) {
        flat.update(dt); bits.update(dt);
        for (const m of tracers) if (m.visible) { m.material.opacity -= dt * 8; if (m.material.opacity <= 0) m.visible = false; }
        for (const r of rings) if (r.visible) {
          const u = r.userData;
          u.t += dt * 0.9;
          r.scale.setScalar(0.2 + u.t * u.size);
          r.material.opacity = (1 - u.t) * 0.55;
          if (u.t >= 1) r.visible = false;
        }
      }
    };
    return fx;
  };
})();
