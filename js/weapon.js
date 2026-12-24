// Khẩu súng săn trên tay: mô hình, giật, nạp từng viên, ngắm.
(function () {
  'use strict';
  const CG = window.CG, { part, merge, lerp } = CG;

  function gunModel() {
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 14), box = new THREE.BoxGeometry(1, 1, 1), H = Math.PI / 2;
    const steel = 0x3c434b, dark = 0x23282d, wood = 0x8a4f28, wood2 = 0x6f3d1e, brass = 0xd9a441, skin = 0xe8b48c, cloth = 0x3f6b4f;
    const body = merge([
      part(cyl, steel, [0, 0.03, -0.62], [H, 0, 0], [0.021, 0.86, 0.021]),
      part(cyl, dark, [0, 0.03, -1.055], [H, 0, 0], [0.025, 0.03, 0.025]),
      part(cyl, dark, [0, -0.018, -0.52], [H, 0, 0], [0.018, 0.62, 0.018]),
      part(box, dark, [0, 0.055, -0.6], null, [0.01, 0.008, 0.8]),
      part(new THREE.SphereGeometry(0.009, 8, 6), brass, [0, 0.067, -1.03]),
      part(box, steel, [0, 0.008, -0.1], null, [0.05, 0.09, 0.26]),
      part(box, brass, [0.0262, 0.012, -0.1], null, [0.002, 0.03, 0.09]),
      part(box, wood, [0, -0.05, 0.09], [0.42, 0, 0], [0.042, 0.075, 0.2]),
      part(box, wood, [0, -0.1, 0.29], [0.17, 0, 0], [0.046, 0.115, 0.28]),
      part(box, dark, [0, -0.128, 0.435], [0.17, 0, 0], [0.047, 0.125, 0.02]),
      part(new THREE.TorusGeometry(0.03, 0.005, 6, 14), dark, [0, -0.055, -0.04], [0, H, 0]),
      // tay phải
      part(new THREE.SphereGeometry(1, 10, 8), skin, [0.012, -0.07, 0.05], [0.4, 0, 0], [0.042, 0.05, 0.06]),
      part(cyl, cloth, [0.07, -0.2, 0.24], [0.95, 0, 0.35], [0.048, 0.4, 0.048])
    ]);
    const pump = merge([
      part(cyl, wood2, [0, -0.018, 0], [H, 0, 0], [0.034, 0.2, 0.031]),
      ...[-3, -2, -1, 0, 1, 2, 3].map((i) => part(cyl, wood, [0, -0.018, i * 0.025], [H, 0, 0], [0.036, 0.008, 0.033])),
      // tay trái
      part(new THREE.SphereGeometry(1, 10, 8), skin, [-0.012, -0.05, 0.02], null, [0.045, 0.035, 0.065]),
      part(cyl, cloth, [-0.1, -0.3, 0.3], [0.75, 0, -0.32], [0.05, 0.7, 0.045])
    ]);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.12 });
    const g = new THREE.Group(), pumpMesh = new THREE.Mesh(pump, mat);
    pumpMesh.position.z = -0.48;
    g.add(new THREE.Mesh(body, mat), pumpMesh);
    return { g, pumpMesh };
  }

  CG.createWeapon = function (audio) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(52, 1, 0.01, 10);
    const fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.3);
    scene.add(fill);
    const key = new THREE.DirectionalLight(0xffe2b0, 3);
    key.position.set(-1.4, 1.5, 0.8);
    scene.add(key);
    const { g, pumpMesh } = gunModel();
    scene.add(g);

    // Chớp lửa đầu nòng.
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, 'rgba(255,255,235,1)'); gr.addColorStop(0.25, 'rgba(255,214,110,.95)');
    gr.addColorStop(0.6, 'rgba(255,120,30,.4)'); gr.addColorStop(1, 'rgba(255,80,0,0)');
    x.fillStyle = gr;
    x.beginPath();
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2, r = i % 2 ? 24 : 62;
      x.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    }
    x.fill();
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    flash.position.set(0, 0.03, -1.1);
    flash.visible = false;
    g.add(flash);
    const flashLight = new THREE.PointLight(0xffb45e, 0, 3);
    flashLight.position.set(0, 0.15, -0.9);
    g.add(flashLight);

    const w = {
      scene, camera,
      // Súng ăn theo ánh sáng của cảnh.
      matchLight(world) {
        fill.color.copy(world.hemi.color); fill.groundColor.copy(world.hemi.groundColor);
        key.color.copy(world.sun.color); key.intensity = world.sun.intensity;
      },
      MAX: 6, ammo: 6, reloading: false,
      cd: 0, kick: 0, pumpT: 1, shellT: 0, dip: 0, swayX: 0, swayY: 0, bob: 0, flashT: 0, zoom: 0,
      reset() { w.ammo = w.MAX; w.reloading = false; w.cd = 0; w.dip = 0; },
      startReload() {
        if (w.reloading || w.ammo >= w.MAX) return;
        w.reloading = true; w.shellT = 0.34;
      },
      // Trả về true nếu viên đạn thật sự được bắn ra.
      tryFire(frenzy) {
        if (w.cd > 0) return false;
        if (!frenzy && w.ammo <= 0) { audio.empty(); w.cd = 0.2; w.startReload(); return false; }
        w.reloading = false;
        if (!frenzy) w.ammo--;
        w.cd = frenzy ? 0.17 : 0.46;
        w.kick = 1; w.pumpT = 0; w.pumped = false; w.flashT = 0.055;
        flash.material.rotation = Math.random() * 6;
        flash.scale.setScalar(0.42 + Math.random() * 0.16);
        audio.shot();
        return true;
      },
      update(dt, s) {
        w.cd -= dt;
        w.kick = Math.max(0, w.kick - dt * 5);
        w.pumpT = Math.min(1, w.pumpT + dt * (s.frenzy ? 7 : 2.9));
        if (!w.pumped && w.pumpT > 0.35) { w.pumped = true; if (!s.frenzy) audio.pump(); }
        if (w.ammo <= 0 && !w.reloading && w.cd <= 0) w.startReload();
        if (w.reloading) {
          w.shellT -= dt;
          if (w.shellT <= 0) {
            w.ammo++; w.shellT = 0.24; audio.shell();
            if (w.ammo >= w.MAX) w.reloading = false;
          }
        }
        w.dip = lerp(w.dip, w.reloading ? 1 : 0, Math.min(1, dt * 11));
        w.zoom = s.zoom;
        w.swayX = lerp(w.swayX, CG.clamp(-s.lookX * 0.9, -0.05, 0.05), Math.min(1, dt * 10));
        w.swayY = lerp(w.swayY, CG.clamp(s.lookY * 0.9, -0.04, 0.04), Math.min(1, dt * 10));
        w.bob += dt * (s.moving ? 9 : 1.6);
        const amp = (s.moving ? 0.011 : 0.003) * (1 - w.zoom * 0.75), k = w.kick * w.kick, z = w.zoom;
        const nudge = w.reloading ? Math.max(0, w.shellT - 0.14) * 0.25 : 0;
        g.position.set(
          lerp(0.25, 0, z) + w.swayX + Math.cos(w.bob) * amp,
          lerp(-0.25, -0.105, z) + w.swayY + Math.abs(Math.sin(w.bob)) * amp - w.dip * 0.07 + nudge + k * 0.012,
          lerp(-0.62, -0.42, z) + k * 0.13);
        g.rotation.set(k * 0.16 + w.dip * 0.42 + w.swayY, lerp(0.11, 0, z) + w.swayX * 1.4 + w.dip * 0.3, w.dip * 0.55);
        pumpMesh.position.z = -0.48 + Math.sin(CG.clamp((w.pumpT - 0.3) / 0.6, 0, 1) * Math.PI) * 0.13;
        w.flashT -= dt;
        flash.visible = w.flashT > 0;
        flashLight.intensity = w.flashT > 0 ? 6 : 0;
      }
    };
    return w;
  };
})();
