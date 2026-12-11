import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toonMat, addOutline } from './toon.js';

/**
 * カスタム .glb モデルを使いたい場合は public/models/ に配置し、
 * ここにパスを指定してください（例: './models/lion.glb'）。
 */
export const CUSTOM_MODEL_URLS = {
  0: null,
  1: null,
  2: null
};

const gltfLoader = new GLTFLoader();

export class CharacterController {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.rig = {};
    this.justRing = null;
    this.swingArc = null;
    this.eyesOpen = [];
    this.eyesHappy = [];
    this.eyesMiss = [];
    this.mixer = null;
    this.actions = {};
    this.currentExpr = 'normal';
    this.buildIdx = 0;
  }

  build(idx) {
    this.buildIdx = idx;
    if (this.group) {
      this.group.traverse(o => {
        if (o.geometry) o.geometry.dispose();
      });
      this.scene.remove(this.group);
    }
    this.mixer = null;
    this.actions = {};
    this.eyesOpen = [];
    this.eyesHappy = [];
    this.eyesMiss = [];

    const g = new THREE.Group();
    this.group = g;

    const furCols = [0xf2a538, 0xfaf7f2, 0xa3adb8];
    const shirtCols = [0xe53935, 0xec407a, 0x1e88e5];
    const capCols = [0xc62828, 0xd81b60, 0x1565c0];

    const mFur = toonMat(furCols[idx]);
    const mShirt = toonMat(shirtCols[idx]);
    const mCap = toonMat(capCols[idx]);
    const mPants = toonMat(0x283546);
    const mWhite = toonMat(0xffffff);
    const mGlove = toonMat(0xf5f5f5);
    const mPink = toonMat(0xf48fb1);
    const mEye = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const mEyeHi = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const mBlush = new THREE.MeshBasicMaterial({ color: 0xff7b9c, transparent: true, opacity: .65 });

    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, par = g, outline = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      if (outline) addOutline(m, 1.07);
      par.add(m);
      return m;
    };

    const hips = new THREE.Group();
    hips.position.set(0, 1.15, 0);
    g.add(hips);

    const legL = new THREE.Group(), legR = new THREE.Group();
    legL.position.set(0, 1.15, -.3);
    legR.position.set(0, 1.15, .3);
    g.add(legL, legR);

    [legL, legR].forEach(lg => {
      add(new THREE.CylinderGeometry(.21, .19, .6, 10), mPants, 0, -.3, 0, 0, 0, 0, lg, true);
      add(new THREE.CylinderGeometry(.18, .16, .52, 10), mPants, .04, -.8, 0, 0, 0, 0, lg, true);
      add(new THREE.BoxGeometry(.54, .22, .34), mWhite, .16, -1.03, 0, 0, 0, 0, lg, true);
      add(new THREE.BoxGeometry(.22, .12, .35), mCap, .28, -1.05, 0, 0, 0, 0, lg, false);
    });

    const torso = new THREE.Group();
    torso.position.set(0, .05, 0);
    torso.rotation.z = -.34;
    hips.add(torso);

    add(new THREE.CylinderGeometry(.46, .52, .85, 14), mShirt, 0, .45, 0, 0, 0, 0, torso, true);
    add(new THREE.CylinderGeometry(.53, .53, .12, 14), toonMat(0x222222), 0, .08, 0, 0, 0, 0, torso);
    add(new THREE.BoxGeometry(.16, .14, .18), toonMat(0xffd54f), .49, .08, 0, 0, 0, 0, torso);

    const sh = new THREE.Group();
    sh.position.set(0, .88, 0);
    torso.add(sh);
    add(new THREE.CylinderGeometry(.49, .46, .7, 14), mShirt, 0, .32, 0, 0, 0, 0, sh, true);
    add(new THREE.CylinderGeometry(.32, .44, .14, 12), mWhite, 0, .68, 0, 0, 0, 0, sh);

    const head = new THREE.Group();
    head.position.set(0, .88, 0);
    head.rotation.z = .28;
    sh.add(head);

    const hY = .45;
    add(new THREE.SphereGeometry(.66, 18, 14), mFur, 0, hY, 0, 0, 0, 0, head, true);
    add(new THREE.SphereGeometry(.58, 16, 12), mCap, -.02, hY + .2, 0, 0, 0, 0, head, true);
    add(new THREE.BoxGeometry(.54, .06, .84), mCap, .48, hY + .34, 0, 0, 0, -.08, head, true);
    add(new THREE.SphereGeometry(.11, 10, 8), mWhite, .58, hY + .45, 0, 0, 0, 0, head);

    [-.23, .23].forEach(ez => {
      const eo = new THREE.Group();
      eo.position.set(.54, hY + .08, ez);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(.095, 10, 10), mEye);
      const hi = new THREE.Mesh(new THREE.SphereGeometry(.035, 6, 6), mEyeHi);
      hi.position.set(.07, .04, ez > 0 ? .02 : -.02);
      eo.add(ball, hi);
      head.add(eo);
      this.eyesOpen.push(eo);

      const eh = new THREE.Mesh(new THREE.TorusGeometry(.08, .022, 6, 12, Math.PI), mEye);
      eh.position.set(.58, hY + .07, ez);
      eh.rotation.y = Math.PI / 2;
      eh.visible = false;
      head.add(eh);
      this.eyesHappy.push(eh);

      const em = new THREE.Mesh(new THREE.BoxGeometry(.03, .035, .15), mEye);
      em.position.set(.59, hY + .08, ez);
      em.rotation.x = ez > 0 ? -.35 : .35;
      em.visible = false;
      head.add(em);
      this.eyesMiss.push(em);

      const bl = new THREE.Mesh(new THREE.SphereGeometry(.08, 8, 6), mBlush);
      bl.position.set(.48, hY - .05, ez * 1.45);
      bl.scale.set(.5, .7, 1.1);
      head.add(bl);
    });

    add(new THREE.SphereGeometry(.1, 10, 8), toonMat(idx === 2 ? 0xf06292 : 0x2b1d14), .66, hY - .06, 0, 0, 0, 0, head);

    if (idx === 0) {
      const mMane = toonMat(0x733f1c);
      for (let i = 0; i < 10; i++) {
        const a = i * Math.PI * 2 / 10;
        add(new THREE.SphereGeometry(.28, 10, 8), mMane, -.1, hY + Math.sin(a) * .56, Math.cos(a) * .56, 0, 0, 0, head, true);
      }
      [-.4, .4].forEach(ez => add(new THREE.SphereGeometry(.18, 10, 8), mFur, -.05, hY + .54, ez, 0, 0, 0, head, true));
      add(new THREE.CylinderGeometry(.06, .06, 1.05, 8), mFur, -.52, .25, 0, 0, 0, .65, hips, true);
      add(new THREE.SphereGeometry(.17, 10, 8), mMane, -.88, -.18, 0, 0, 0, 0, hips, true);
    } else if (idx === 1) {
      [-.24, .24].forEach(ez => {
        add(new THREE.CylinderGeometry(.14, .16, 1.05, 10), mFur, -.05, hY + .9, ez, 0, 0, -.1, head, true);
        add(new THREE.CylinderGeometry(.07, .09, .78, 8), mPink, .05, hY + .9, ez, 0, 0, -.1, head);
      });
      add(new THREE.SphereGeometry(.25, 10, 8), mWhite, -.54, .1, 0, 0, 0, 0, hips, true);
    } else {
      [-.45, .45].forEach(ez => {
        add(new THREE.SphereGeometry(.33, 12, 10), mFur, -.08, hY + .48, ez, 0, 0, 0, head, true);
        add(new THREE.SphereGeometry(.19, 10, 8), mPink, .05, hY + .48, ez, 0, 0, 0, head);
      });
      add(new THREE.CylinderGeometry(.04, .02, 1.5, 8), mPink, -.76, .05, 0, 0, 0, .95, hips);
    }

    const armGrp = new THREE.Group();
    armGrp.position.set(.22, .56, 0);
    sh.add(armGrp);
    [-.34, .34].forEach(az => {
      add(new THREE.CylinderGeometry(.13, .11, .92, 10), mFur, .18, -.42, az, 0, 0, .22, armGrp, true);
      add(new THREE.SphereGeometry(.13, 8, 8), mGlove, .3, -.86, az, 0, 0, 0, armGrp, true);
    });

    const wrist = new THREE.Group();
    wrist.position.set(.32, -.84, 0);
    armGrp.add(wrist);
    add(new THREE.CylinderGeometry(.042, .042, 1.95, 8), toonMat(0xd5dde4), .22, -.92, 0, 0, 0, .22, wrist);
    const clubHead = add(new THREE.BoxGeometry(.42, .22, .24), toonMat(0x2c343d), .45, -1.84, -.04, 0, 0, .22, wrist, true);

    this.justRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.65, 28),
      new THREE.MeshBasicMaterial({ color: 0xffeb3b, side: THREE.DoubleSide, transparent: true, opacity: 0 })
    );
    this.justRing.rotation.x = -Math.PI / 2;
    this.justRing.position.y = .08;
    g.add(this.justRing);

    this.swingArc = new THREE.Mesh(
      new THREE.TorusGeometry(2.05, .07, 8, 28, Math.PI * .85),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })
    );
    this.swingArc.position.set(.7, 1.4, 0);
    this.swingArc.rotation.y = Math.PI / 2;
    this.swingArc.rotation.x = -.4;
    g.add(this.swingArc);

    this.rig = { hips, torso, sh, head, armGrp, wrist, legL, legR, clubHead };
    this.scene.add(g);

    const customUrl = CUSTOM_MODEL_URLS[idx];
    if (customUrl) {
      this._tryLoadGLB(customUrl, g);
    }
  }

  _tryLoadGLB(url, fallbackGroup) {
    gltfLoader.load(
      url,
      gltf => {
        if (this.group !== fallbackGroup) return;
        while (fallbackGroup.children.length > 2) {
          fallbackGroup.remove(fallbackGroup.children[0]);
        }
        const model = gltf.scene;
        model.traverse(o => {
          if (o.isMesh) {
            o.castShadow = true;
            const col = o.material?.color ? o.material.color.clone() : new THREE.Color(0xffffff);
            o.material = toonMat(col, { map: o.material?.map || null });
            addOutline(o, 1.03);
          }
        });
        fallbackGroup.add(model);
        if (gltf.animations?.length) {
          this.mixer = new THREE.AnimationMixer(model);
          gltf.animations.forEach(clip => {
            this.actions[clip.name] = this.mixer.clipAction(clip);
          });
          if (this.actions.Idle) this.actions.Idle.play();
        }
      },
      undefined,
      () => { /* Keep procedural chibi golfer if GLB not found */ }
    );
  }

  setExpression(expr) {
    if (this.currentExpr === expr) return;
    this.currentExpr = expr;
    this.eyesOpen.forEach(e => { e.visible = expr === 'normal' || expr === 'focus'; });
    this.eyesHappy.forEach(e => { e.visible = expr === 'happy'; });
    this.eyesMiss.forEach(e => { e.visible = expr === 'miss'; });
  }

  animate(dt, animT, s, swingState, clubs, greenY) {
    if (!this.group || !this.rig.hips) return;
    if (this.mixer) {
      this.mixer.update(dt);
      this.group.position.y = greenY(this.group.position.x, this.group.position.z);
      return;
    }

    const isPutt = clubs[s.club].a === 0;
    let hipY = 0, hipZ = 0, shY = 0, shX = 0, armX = 0, armZ = 0, wristX = 0, wristZ = 0;
    let headY = 0, headZ = .28, torsoZ = -.34, footLX = 0, footRX = 0, footRZ = 0, jumpY = 0, snappy = false;

    if (s.ph === 'done') {
      if (s.happyPose) {
        this.setExpression('happy');
        jumpY = Math.abs(Math.sin(animT * 6.2)) * .75;
        armX = -2.25; armZ = .45; shY = Math.sin(animT * 6.2) * .28; torsoZ = -.1; headZ = .12;
      } else if (s.missPose) {
        this.setExpression('miss');
        torsoZ = -.72; armX = .6; headZ = .62; shY = Math.sin(animT * 2) * .08;
      } else {
        this.setExpression('happy');
        jumpY = Math.abs(Math.sin(animT * 5)) * .45; armX = -1.8; armZ = .3; torsoZ = -.18;
      }
    } else if (s.ph === 'aim' || s.ph === 'flyover') {
      this.setExpression('normal');
      const wag = Math.sin(animT * 4.8) * .045 * (Math.sin(animT * 1.1) > .3 ? 1 : 0);
      armX = Math.sin(animT * 2.2) * .022;
      wristX = wag;
      torsoZ = -.34 + Math.sin(animT * 2.0) * .012;
    } else if (s.ph === 'pow' || s.ph === 'acc' || s.ph === 'pull') {
      this.setExpression('focus');
      const p = s.ph === 'pow' ? s.g : s.pw;
      if (isPutt) {
        armX = -p * .52; shY = -p * .1; headY = p * .1;
      } else {
        hipY = -p * .58; hipZ = .14 * p; shY = -p * .88; shX = .2 * p;
        armX = -p * 1.48; armZ = p * .42; wristX = -p * .92; wristZ = p * .25;
        headY = p * 1.15; footLX = .22 * p;
      }
    } else if (swingState.swingTime >= 0) {
      this.setExpression(s.missPose ? 'miss' : 'focus');
      swingState.swingTime += dt;
      const u = Math.min(1, swingState.swingTime / swingState.swingDur);
      const p = swingState.swingPow;
      snappy = (u < .42);
      if (isPutt) {
        const t = Math.min(1, u * 3.6), ease = 1 - Math.pow(1 - t, 3);
        armX = (-p * .52) + (p * 1.04) * ease;
        shY = (-p * .1) + (p * .2) * ease;
        headY = (u > .45) ? Math.min(.35, (u - .45) * .8) : p * .08 * (1 - ease);
      } else if (s.missPose && u > .48) {
        const k = Math.min(1, (u - .48) / .35), e = 1 - Math.pow(1 - k, 2);
        hipY = .25; hipZ = -.1; shY = .35 * (1 - e * .5); torsoZ = -.34 - .25 * e;
        armX = .55 - .35 * e; armZ = .1; wristX = .1 - .45 * e; headZ = .28 - .28 * e; headY = 0; footRX = -.25 * (1 - e * .5);
      } else {
        if (u < .22) {
          const k = u / .22, k2 = k * k, lag = Math.pow(k, 2.4);
          hipY = -p * .58 + (p * 1.02) * Math.pow(k, 1.5); hipZ = .14 * p - .3 * p * k;
          shY = -p * .88 + (p * 1.18) * k2; shX = .2 * p - .28 * p * k2;
          armX = -p * 1.48 + (p * 1.58) * Math.pow(k, 2.1); armZ = p * .42 * (1 - k2);
          wristX = -p * .92 + (p * .88) * lag; wristZ = p * .25 * (1 - lag);
          headY = p * 1.15 * (1 - k2 * .6); footLX = .22 * p * (1 - k); footRX = -.18 * p * k2;
        } else if (u < .68) {
          const k = (u - .22) / .46, e = 1 - Math.pow(1 - k, 2.5);
          hipY = p * .44 + .52 * e; hipZ = -.16 * p - .04 * e;
          shY = p * .30 + 1.05 * e; shX = -.08 * p - .14 * e;
          armX = p * .10 + 1.75 * e; armZ = -.22 * e; wristX = -.04 * p + .68 * e;
          headY = p * .45 * (1 - e) - .38 * e; headZ = .28 - .14 * e; torsoZ = -.34 + .26 * e;
          footRX = -.18 * p - .45 * e; footRZ = -.28 * e;
        } else {
          hipY = p * .44 + .52; hipZ = -.16 * p - .04; shY = p * .30 + 1.05; shX = -.08 * p - .14;
          armX = p * .10 + 1.75; armZ = -.22; wristX = -.04 * p + .68; headY = -.38; headZ = .14; torsoZ = -.08;
          footRX = -.18 * p - .45; footRZ = -.28;
        }
        if (u > .15 && u < .38) this.swingArc.material.opacity = Math.sin((u - .15) / .23 * Math.PI) * .78;
        else this.swingArc.material.opacity = 0;
      }
    }

    const r = this.rig;
    const sm = snappy ? Math.min(1, dt * 42) : Math.min(1, dt * 18);
    r.hips.rotation.y += (hipY - r.hips.rotation.y) * sm;
    r.hips.position.z += (hipZ - r.hips.position.z) * sm;
    r.torso.rotation.z += (torsoZ - r.torso.rotation.z) * sm;
    r.sh.rotation.y += (shY - r.sh.rotation.y) * sm;
    r.sh.rotation.x += (shX - r.sh.rotation.x) * sm;
    r.armGrp.rotation.x += (armX - r.armGrp.rotation.x) * sm;
    r.armGrp.rotation.z += (armZ - r.armGrp.rotation.z) * sm;
    r.wrist.rotation.x += (wristX - r.wrist.rotation.x) * sm;
    r.wrist.rotation.z += (wristZ - r.wrist.rotation.z) * sm;
    r.head.rotation.y += (headY - r.head.rotation.y) * sm;
    r.head.rotation.z += (headZ - r.head.rotation.z) * sm;
    r.legL.rotation.x += (footLX - r.legL.rotation.x) * sm;
    r.legR.rotation.x += (footRX - r.legR.rotation.x) * sm;
    r.legR.rotation.z += (footRZ - r.legR.rotation.z) * sm;
    this.group.position.y = greenY(this.group.position.x, this.group.position.z) + jumpY;

    if (swingState.justFlash > 0) {
      swingState.justFlash -= dt;
      this.justRing.material.opacity = Math.max(0, swingState.justFlash * 2);
    } else {
      this.justRing.material.opacity = 0;
    }
  }
}
