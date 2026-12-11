import * as THREE from 'three';
import { G } from '../data/courses.js';

export class EffectsManager {
  constructor(scene, stage, cam) {
    this.scene = scene;
    this.stage = stage;
    this.cam = cam;

    /* Dynamic 3D Ribbon Trail */
    this.MAX_PTS = 36;
    this.pts = [];
    this.ribbonGeo = new THREE.BufferGeometry();
    const posArr = new Float32Array(this.MAX_PTS * 2 * 3);
    const colArr = new Float32Array(this.MAX_PTS * 2 * 3);
    const idxArr = [];
    for (let i = 0; i < this.MAX_PTS - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idxArr.push(a, b, c, b, d, c);
    }
    this.ribbonGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    this.ribbonGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    this.ribbonGeo.setIndex(idxArr);
    this.ribbonMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.ribbon = new THREE.Mesh(this.ribbonGeo, this.ribbonMat);
    this.ribbon.frustumCulled = false;
    this.ribbon.visible = false;
    scene.add(this.ribbon);

    /* Particle Pool */
    this.parts = [];
    const pGeo = new THREE.DodecahedronGeometry(.26, 0);
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 }));
      m.visible = false;
      scene.add(m);
      this.parts.push({ m, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1 });
    }
  }

  clearTrail() {
    this.pts = [];
    this.ribbon.visible = false;
  }

  pushTrailPoint(x, y, z, justTrail, animT) {
    let col = new THREE.Color(0xffffff);
    if (justTrail === 2) col.setHex(0xff5252);
    else if (justTrail === 3) col.setHex(0x40e0ff);
    else if (justTrail === 1) col.setHSL((animT * 1.4) % 1, 0.95, 0.62);

    this.pts.push({ p: new THREE.Vector3(x, y, z), c: col, age: 0 });
    if (this.pts.length > this.MAX_PTS) this.pts.shift();
  }

  update(dt) {
    /* Update ribbon */
    for (let i = this.pts.length - 1; i >= 0; i--) {
      this.pts[i].age += dt;
      if (this.pts[i].age > 1.15) this.pts.splice(i, 1);
    }

    if (this.pts.length >= 2) {
      this.ribbon.visible = true;
      const pos = this.ribbonGeo.attributes.position.array;
      const col = this.ribbonGeo.attributes.color.array;
      const camPos = this.cam.position;

      for (let i = 0; i < this.MAX_PTS; i++) {
        const ptIdx = Math.min(i, this.pts.length - 1);
        const cur = this.pts[ptIdx];
        const next = this.pts[Math.min(ptIdx + 1, this.pts.length - 1)];
        const prev = this.pts[Math.max(ptIdx - 1, 0)];
        const tan = new THREE.Vector3().subVectors(next.p, prev.p).normalize();
        const toCam = new THREE.Vector3().subVectors(camPos, cur.p).normalize();
        const side = new THREE.Vector3().crossVectors(tan, toCam).normalize();
        if (side.lengthSq() < 0.01) side.set(1, 0, 0);

        const tNorm = i / Math.max(1, this.pts.length - 1);
        const fade = i < this.pts.length ? Math.max(0, 1 - cur.age / 1.15) * (0.2 + 0.8 * tNorm) : 0;
        const halfW = 0.42 * fade;

        const vA = cur.p.clone().addScaledVector(side, halfW);
        const vB = cur.p.clone().addScaledVector(side, -halfW);
        const base = i * 6;
        pos[base] = vA.x; pos[base + 1] = vA.y; pos[base + 2] = vA.z;
        pos[base + 3] = vB.x; pos[base + 4] = vB.y; pos[base + 5] = vB.z;

        col[base] = cur.c.r; col[base + 1] = cur.c.g; col[base + 2] = cur.c.b;
        col[base + 3] = cur.c.r; col[base + 4] = cur.c.g; col[base + 5] = cur.c.b;
      }
      this.ribbonGeo.attributes.position.needsUpdate = true;
      this.ribbonGeo.attributes.color.needsUpdate = true;
    } else {
      this.ribbon.visible = false;
    }

    /* Update particles */
    for (const p of this.parts) {
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= G * dt;
        p.m.position.x += p.vx * dt;
        p.m.position.y = Math.max(.05, p.m.position.y + p.vy * dt);
        p.m.position.z += p.vz * dt;
        p.m.rotation.x += dt * 6;
        p.m.rotation.y += dt * 4;
        p.m.material.opacity = Math.max(0, p.life / p.maxLife);
        if (p.life <= 0) p.m.visible = false;
      }
    }
  }

  spawnBurst(x, y, z, col, cnt = 14, spd = 9) {
    let n = 0;
    for (const p of this.parts) {
      if (p.life <= 0 && n < cnt) {
        p.m.material.color.setHex(col);
        p.m.material.opacity = 1;
        p.m.visible = true;
        p.m.position.set(x, y, z);
        p.m.scale.setScalar(.7 + Math.random() * .7);
        const a = Math.random() * 6.28, sp = (.4 + Math.random() * .8) * spd;
        p.vx = Math.cos(a) * sp;
        p.vy = 3.2 + Math.random() * spd * .85;
        p.vz = Math.sin(a) * sp;
        p.maxLife = p.life = .55 + Math.random() * .45;
        n++;
      }
    }
  }

  sfxPop(txt, col = '#fff', xPct = 50, yPct = 42) {
    const el = document.createElement('div');
    el.className = 'sfx';
    el.textContent = txt;
    el.style.color = col;
    el.style.left = xPct + '%';
    el.style.top = yPct + '%';
    const rot = (Math.random() - .5) * 20;
    this.stage.appendChild(el);
    const anim = el.animate([
      { opacity: 0, transform: `translate(-50%,-50%) scale(.45) rotate(${rot}deg)` },
      { opacity: 1, transform: `translate(-50%,-72%) scale(1.22) rotate(${rot}deg)`, offset: .14 },
      { opacity: .92, transform: `translate(-50%,-86%) scale(1.0) rotate(${rot}deg)`, offset: .32 },
      { opacity: .52, transform: `translate(-50%,-112%) scale(.96) rotate(${rot}deg)`, offset: .65 },
      { opacity: 0, transform: `translate(-50%,-145%) scale(.92) rotate(${rot}deg)` }
    ], { duration: 1850, easing: 'ease-out' });
    anim.onfinish = () => el.remove();
  }

  sfxPop3D(txt, col, wx, wy, wz) {
    const v = new THREE.Vector3(wx, wy, wz).project(this.cam);
    this.sfxPop(
      txt,
      col,
      Math.max(12, Math.min(88, (v.x * .5 + .5) * 100)),
      Math.max(16, Math.min(82, (-v.y * .5 + .5) * 100))
    );
  }
}
