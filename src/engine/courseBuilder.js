import * as THREE from 'three';
import { BIOMES } from '../data/courses.js';
import { baseTerrainY, greenY, setCourseTerrain, lie } from './terrain.js';
import { toonMat, addOutline, mkTex, createWaterShaderMaterial } from './toon.js';

const texRough = mkTex(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#255c20';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(130,210,90,.09)' : i % 2 === 0 ? 'rgba(8,30,6,.22)' : 'rgba(65,140,45,.13)';
    ctx.fillRect((i * 73) % w, (i * 137) % h, 2 + (i % 3), 2 + (i % 2));
  }
}, 42, 58);

const texFair = mkTex(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#3ea832';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#5ac948';
  ctx.fillRect(0, 0, w, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,.06)';
  for (let x = 0; x < w; x += 64) ctx.fillRect(x, 0, 32, h);
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,35,0,.06)';
    ctx.fillRect((i * 97) % w, (i * 53) % h, 2, 2);
  }
}, 1, 1);

const texGreen = mkTex(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#75d65c';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 32) {
    ctx.fillStyle = y % 64 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.045)';
    ctx.fillRect(0, y, w, 16);
  }
  for (let i = 0; i < 800; i++) {
    ctx.fillStyle = 'rgba(255,255,255,.04)';
    ctx.fillRect((i * 61) % w, (i * 113) % h, 1, 1);
  }
}, 3, 3);

const texSand = mkTex(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#f0db9c';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(195,162,95,.35)';
  ctx.lineWidth = 3;
  for (let y = 6; y < h; y += 14) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + Math.sin(x * .08) * 2);
    ctx.stroke();
  }
}, 2, 2);

const texBark = mkTex(64, 128, (ctx, w, h) => {
  ctx.fillStyle = '#633f24';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 80; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(30,15,5,.25)' : 'rgba(130,90,55,.18)';
    ctx.fillRect((i * 19) % w, (i * 31) % h, 3, 14 + (i % 12));
  }
}, 1, 1);

const gTrunk = new THREE.CylinderGeometry(.55, .95, 3.4, 8);
const gC1 = new THREE.ConeGeometry(4.3, 5.6, 10);
const gC2 = new THREE.ConeGeometry(3.4, 5.0, 10);
const gC3 = new THREE.ConeGeometry(2.3, 4.2, 10);
const gB1 = new THREE.SphereGeometry(2.6, 10, 8);
const gB2 = new THREE.SphereGeometry(2.1, 10, 8);
const gB3 = new THREE.SphereGeometry(1.7, 10, 8);

const mTrunk = toonMat(0x70482b, { map: texBark });
const mC1 = toonMat(0x1b6b27);
const mC2 = toonMat(0x278834);
const mC3 = toonMat(0x36a646);
const mTrunkFade = new THREE.MeshLambertMaterial({ color: 0x6d4728, transparent: true, opacity: .18, depthWrite: false });
const mC1Fade = new THREE.MeshLambertMaterial({ color: 0x1b6326, transparent: true, opacity: .18, depthWrite: false });
const mC2Fade = new THREE.MeshLambertMaterial({ color: 0x237930, transparent: true, opacity: .18, depthWrite: false });
const mC3Fade = new THREE.MeshLambertMaterial({ color: 0x2d903b, transparent: true, opacity: .18, depthWrite: false });

const sharedGeos = new Set([gTrunk, gC1, gC2, gC3, gB1, gB2, gB3]);
const sharedMats = new Set([mTrunk, mC1, mC2, mC3, mTrunkFade, mC1Fade, mC2Fade, mC3Fade]);
const sharedTexs = new Set([texRough, texFair, texGreen, texSand, texBark]);

function deformGeoToTerrain(geo, ox, oz, yOff = 0, useGreen = false) {
  const pos = geo.attributes.position;
  for (let j = 0; j < pos.count; j++) {
    const wx2 = ox + pos.getX(j), wz2 = oz + pos.getZ(j);
    pos.setY(j, (useGreen ? greenY(wx2, wz2) : baseTerrainY(wx2, wz2)) + yOff);
  }
  geo.computeVertexNormals();
}

export class CourseBuilder {
  constructor(scene, hillsGroup) {
    this.scene = scene;
    this.hillsGroup = hillsGroup;
    this.cg = null;
    this.pinFlagGrp = null;
    this.fg = null;
    this.flagGeo = null;
    this.teePeg = null;
    this.slopeDots = [];
    this.treeMeshes = [];
    this.waterMats = [];
    this.birds = [];
    this.slopeContext = { gc: course.gc, slope: course.slope };
  }

  build(course, idx, sun, highQuality = true) {
    setCourseTerrain(course);
    if (this.cg) {
      this.cg.traverse(o => {
        if (o.geometry && !sharedGeos.has(o.geometry)) o.geometry.dispose();
        if (o.material && !sharedMats.has(o.material)) {
          if (o.material.map && !sharedTexs.has(o.material.map)) o.material.map.dispose();
          o.material.dispose();
        }
      });
      this.scene.remove(this.cg);
    }

    const cg = new THREE.Group();
    this.cg = cg;
    this.scene.add(cg);
    this.slopeDots = [];
    this.treeMeshes = [];
    this.waterMats = [];
    this.birds = [];
    this.slopeContext = { gc: course.gc, slope: course.slope };

    const biome = BIOMES[course.theme || 'forest'];
    if (this.hillsGroup) {
      this.hillsGroup.children.forEach((h, hi) => {
        if (h.userData.tier === 'far') h.material.color.setHex(biome.hillFar);
        else h.material.color.setHex(hi % 2 ? biome.hill1 : biome.hill2);
      });
    }

    const { gc: GC, gr: GRR, pin: PIN, par: PAR, slope: SLOPE, trees, ponds, bk: bunk, fw: fwr, ob: OB } = course;
    sun.target.position.set(GC.x * .5, 0, GC.z * .5);
    sun.position.set(GC.x * .5 - 85, 150, GC.z * .5 + 65);

    const groundGeo = new THREE.PlaneGeometry(1000, 1300, 64, 84);
    groundGeo.rotateX(-Math.PI / 2);
    deformGeoToTerrain(groundGeo, 0, -280, 0, false);
    const ground = new THREE.Mesh(groundGeo, toonMat(biome.rough === 0x8d7b42 ? 0xc2ab6e : 0xffffff, { map: texRough }));
    if (biome.rough === 0x8d7b42) ground.material.color.setHex(0xdcc27a);
    else ground.material.color.setHex(0xb8e0ac);
    ground.position.set(0, 0, -280);
    ground.receiveShadow = true;
    cg.add(ground);

    fwr.forEach(r => {
      const w = r[1] - r[0], h = r[2] - r[3], cx2 = (r[0] + r[1]) / 2, cz2 = (r[2] + r[3]) / 2;
      const tf = texFair.clone();
      tf.needsUpdate = true;
      tf.repeat.set(Math.max(1, w / 18), Math.max(1, h / 24));
      const fGeo = new THREE.PlaneGeometry(w, h, Math.max(4, Math.round(w / 6)), Math.max(6, Math.round(h / 8)));
      fGeo.rotateX(-Math.PI / 2);
      deformGeoToTerrain(fGeo, cx2, cz2, .055, false);
      const m = new THREE.Mesh(fGeo, toonMat(0xffffff, { map: tf }));
      m.position.set(cx2, 0, cz2);
      m.receiveShadow = true;
      cg.add(m);
    });

    const ty0 = baseTerrainY(0, 0);
    const teePad = new THREE.Mesh(new THREE.BoxGeometry(10.5, .18, 7.2), toonMat(0x69c255));
    teePad.position.set(0, ty0 + .04, 0);
    teePad.receiveShadow = true;
    cg.add(teePad);

    const signPost = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, 1.55, 8), mTrunk);
    signPost.position.set(-5.8, ty0 + .75, 0);
    signPost.castShadow = true;
    cg.add(signPost);

    const signTex = mkTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = '#1f5427';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('HOLE ' + (idx + 1), w / 2, 54);
      ctx.fillStyle = '#ffe082';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('PAR ' + PAR, w / 2, 102);
    }, 1, 1);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(.18, .92, 1.65), toonMat(0xffffff, { map: signTex }));
    signBoard.position.set(-5.8, ty0 + 1.45, 0);
    signBoard.castShadow = true;
    addOutline(signBoard, 1.05);
    cg.add(signBoard);

    [-3.8, 3.8].forEach(tx => {
      const tm = new THREE.Mesh(new THREE.SphereGeometry(.4, 12, 10), toonMat(0xfafafa));
      tm.position.set(tx, ty0 + .34, 0);
      tm.castShadow = true;
      addOutline(tm, 1.08);
      cg.add(tm);
    });

    this.teePeg = new THREE.Mesh(new THREE.CylinderGeometry(.09, .045, .56, 8), toonMat(0xffe082));
    this.teePeg.position.set(0, ty0 + .28, 0);
    cg.add(this.teePeg);

    const frGeo = new THREE.RingGeometry(GRR - .15, GRR + 2.2, 48, 4);
    frGeo.rotateX(-Math.PI / 2);
    deformGeoToTerrain(frGeo, GC.x, GC.z, .022, true);
    const fringe = new THREE.Mesh(frGeo, toonMat(0x52a442));
    fringe.position.set(GC.x, 0, GC.z);
    fringe.receiveShadow = true;
    cg.add(fringe);

    const grGeo = new THREE.RingGeometry(0, GRR, 48, 12);
    grGeo.rotateX(-Math.PI / 2);
    const grPos = grGeo.attributes.position, grUv = grGeo.attributes.uv;
    for (let j = 0; j < grPos.count; j++) {
      const lx = grPos.getX(j), lz = grPos.getZ(j);
      grPos.setY(j, greenY(GC.x + lx, GC.z + lz) + .038);
      grUv.setXY(j, lx / 16, lz / 16);
    }
    grGeo.computeVertexNormals();
    const grn = new THREE.Mesh(grGeo, toonMat(0xffffff, { map: texGreen }));
    grn.position.set(GC.x, 0, GC.z);
    grn.receiveShadow = true;
    cg.add(grn);

    const gridPts = [], stepG = 2.4, rLim = (GRR - .35) * (GRR - .35);
    for (let gx = -GRR; gx <= GRR; gx += stepG) {
      for (let gz = -GRR; gz < GRR; gz += 1.2) {
        const gz2 = gz + 1.2;
        if (gx * gx + gz * gz <= rLim && gx * gx + gz2 * gz2 <= rLim) {
          gridPts.push(gx, greenY(GC.x + gx, GC.z + gz) + .046, gz, gx, greenY(GC.x + gx, GC.z + gz2) + .046, gz2);
        }
        if (gz * gz + gx * gx <= rLim && gz2 * gz2 + gx * gx <= rLim) {
          gridPts.push(gz, greenY(GC.x + gz, GC.z + gx) + .046, gx, gz2, greenY(GC.x + gz2, GC.z + gx) + .046, gx);
        }
      }
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPts, 3));
    const greenGrid = new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: 0xdcffc8, transparent: true, opacity: .45 }));
    greenGrid.position.set(GC.x, 0, GC.z);
    cg.add(greenGrid);

    const arrowGeo = new THREE.ConeGeometry(.38, 1.05, 3);
    arrowGeo.rotateX(Math.PI / 2);
    const slMag = Math.hypot(SLOPE.x, SLOPE.z), slAng = Math.atan2(SLOPE.x, SLOPE.z);
    const dotCol = slMag > .8 ? 0xff5252 : slMag > .55 ? 0xffca28 : 0x40e0ff;
    for (let k = 0; k < 32; k++) {
      const ang = k * 2.39996, rad = Math.sqrt((k + .5) / 32) * (GRR - 1.8);
      const dm = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: dotCol, transparent: true, opacity: .88 }));
      dm.scale.set(1, .22, 1);
      dm.rotation.y = slAng;
      const ox = Math.cos(ang) * rad, oz = Math.sin(ang) * rad;
      dm.position.set(GC.x + ox, greenY(GC.x + ox, GC.z + oz) + .09, GC.z + oz);
      cg.add(dm);
      this.slopeDots.push({ m: dm, ox, oz, ph: Math.random() * 6.28 });
    }

    const mRock = toonMat(0x7c858b);
    ponds.forEach((p, pi) => {
      const wy = .02;
      const bkGeo = new THREE.RingGeometry(p.r - .4, p.r + 2.3, 40, 3);
      bkGeo.rotateX(-Math.PI / 2);
      const bPos = bkGeo.attributes.position;
      for (let j = 0; j < bPos.count; j++) {
        const wx2 = p.x + bPos.getX(j), wz2 = p.z + bPos.getZ(j);
        bPos.setY(j, Math.max(wy + .03, baseTerrainY(wx2, wz2) + .09));
      }
      bkGeo.computeVertexNormals();
      const bank = new THREE.Mesh(bkGeo, toonMat(0xc4b07b));
      bank.position.set(p.x, 0, p.z);
      bank.receiveShadow = true;
      cg.add(bank);

      const wMat = createWaterShaderMaterial(p.r);
      this.waterMats.push(wMat);
      const wat = new THREE.Mesh(new THREE.CircleGeometry(p.r, 44), wMat);
      wat.rotation.x = -Math.PI / 2;
      wat.position.set(p.x, wy + .03, p.z);
      cg.add(wat);

      for (let rk = 0; rk < 5; rk++) {
        const ra = pi * 1.7 + rk * 1.25, rr = p.r + 1.1 + (rk % 2) * .5;
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(.58 + (rk % 3) * .22, 0), mRock);
        const rx = p.x + Math.cos(ra) * rr, rz = p.z + Math.sin(ra) * rr;
        rock.position.set(rx, Math.max(wy + .22, baseTerrainY(rx, rz) + .26), rz);
        rock.scale.set(1.2, .65, 1);
        rock.rotation.y = ra;
        rock.castShadow = true;
        addOutline(rock, 1.07);
        cg.add(rock);
      }
    });

    bunk.forEach(b => {
      const lipGeo = new THREE.RingGeometry(b.r - .3, b.r + 1.5, 36, 4);
      lipGeo.rotateX(-Math.PI / 2);
      const lPos = lipGeo.attributes.position;
      for (let j = 0; j < lPos.count; j++) {
        const lx = lPos.getX(j), lz = lPos.getZ(j), d = Math.hypot(lx, lz);
        const t = Math.max(0, Math.min(1, (d - (b.r - .3)) / 1.8));
        lPos.setY(j, baseTerrainY(b.x + lx, b.z + lz) + .12 + .28 * Math.sin(t * Math.PI));
      }
      lipGeo.computeVertexNormals();
      const lip = new THREE.Mesh(lipGeo, toonMat(0xd2bc80));
      lip.position.set(b.x, 0, b.z);
      lip.receiveShadow = true;
      cg.add(lip);

      const sGeo = new THREE.RingGeometry(0, b.r, 36, 6);
      sGeo.rotateX(-Math.PI / 2);
      deformGeoToTerrain(sGeo, b.x, b.z, .12, false);
      const snd = new THREE.Mesh(sGeo, toonMat(0xffffff, { map: texSand }));
      snd.position.set(b.x, 0, b.z);
      snd.receiveShadow = true;
      cg.add(snd);
    });

    trees.forEach((t, ti) => {
      const g = new THREE.Group(), sc = .88 + (ti % 5) * .085;
      const tr = new THREE.Mesh(gTrunk, mTrunk);
      tr.position.y = 1.7;
      tr.castShadow = true;
      tr.receiveShadow = true;
      let c1, c2, c3, c4 = null;
      if (biome.treeStyle === 'palm' || (ti % 3 === 0 && biome.treeStyle !== 'pine')) {
        c1 = new THREE.Mesh(gB1, mC1); c1.position.set(-.6, 5.2, .4); c1.scale.set(1.15, .9, 1.1); c1.castShadow = true;
        c2 = new THREE.Mesh(gB2, mC2); c2.position.set(1.3, 6.1, -.4); c2.castShadow = true;
        c3 = new THREE.Mesh(gB3, mC3); c3.position.set(-.3, 7.3, -.2); c3.castShadow = true;
        c4 = new THREE.Mesh(gB2, mC1); c4.position.set(-1.3, 6.3, -.8); c4.castShadow = true;
        g.add(c4);
      } else {
        c1 = new THREE.Mesh(gC1, mC1); c1.position.y = 5.6; c1.castShadow = true;
        c2 = new THREE.Mesh(gC2, mC2); c2.position.y = 8.5; c2.castShadow = true;
        c3 = new THREE.Mesh(gC3, mC3); c3.position.y = 11.3; c3.castShadow = true;
      }
      g.add(tr, c1, c2, c3);
      g.scale.setScalar(sc);
      g.position.set(t[0], baseTerrainY(t[0], t[1]), t[1]);
      g.rotation.y = (ti * 1.37) % 6.28;
      cg.add(g);
      this.treeMeshes.push({ g, x: t[0], z: t[1], tr, c1, c2, c3, c4, faded: false });
    });

    /* Instanced grass tufts & wildflowers in rough */
    const tuftCount = highQuality ? 280 : 100;
    const tuftGeo = new THREE.ConeGeometry(.24, .78, 4);
    tuftGeo.translate(0, .39, 0);
    const tuftMat = toonMat(course.theme === 'desert' ? 0x9aa34c : 0x3b8f34);
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let k = 0; k < tuftCount * 3 && placed < tuftCount; k++) {
      const rx = OB[0] + 4 + ((k * 37.7) % Math.max(20, OB[1] - OB[0] - 8));
      const rz = -10 - ((k * 53.3) % Math.max(40, Math.abs(OB[2]) - 20));
      if (lie(rx, rz) === 'rough') {
        dummy.position.set(rx, baseTerrainY(rx, rz), rz);
        dummy.rotation.set(0, (k * 1.1) % 6.28, (k % 2 ? .08 : -.08));
        dummy.scale.setScalar(.8 + (k % 4) * .22);
        dummy.updateMatrix();
        tufts.setMatrixAt(placed++, dummy.matrix);
      }
    }
    tufts.count = placed;
    cg.add(tufts);

    /* Wildflower accents */
    const flwCount = highQuality ? 75 : 25;
    const flwGeo = new THREE.DodecahedronGeometry(.2, 0);
    const flwMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    const flws = new THREE.InstancedMesh(flwGeo, flwMat, flwCount);
    let fp = 0;
    for (let k = 0; k < flwCount * 4 && fp < flwCount; k++) {
      const rx = OB[0] + 5 + ((k * 43.1) % Math.max(20, OB[1] - OB[0] - 10));
      const rz = -15 - ((k * 61.9) % Math.max(40, Math.abs(OB[2]) - 25));
      if (lie(rx, rz) === 'rough') {
        dummy.position.set(rx, baseTerrainY(rx, rz) + .24, rz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(.9 + (k % 3) * .25);
        dummy.updateMatrix();
        flws.setMatrixAt(fp++, dummy.matrix);
      }
    }
    flws.count = fp;
    cg.add(flws);

    /* H18 Championship Gallery Stand */
    if (idx === 17) {
      const stand = new THREE.Group();
      const sBase = new THREE.Mesh(new THREE.BoxGeometry(22, 4.5, 6), toonMat(0xebeef2));
      sBase.position.y = 2.25; sBase.castShadow = true; addOutline(sBase, 1.02);
      const sRoof = new THREE.Mesh(new THREE.BoxGeometry(23, .6, 7.2), toonMat(0xd32f2f));
      sRoof.position.y = 5.6; sRoof.castShadow = true;
      stand.add(sBase, sRoof);
      stand.position.set(GC.x, baseTerrainY(GC.x, GC.z - GRR - 14), GC.z - GRR - 14);
      cg.add(stand);
    }

    /* Circling birds */
    for (let bi = 0; bi < 4; bi++) {
      const bg = new THREE.Group();
      const wL = new THREE.Mesh(new THREE.BoxGeometry(.7, .06, .24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      wL.position.x = -.35;
      const wR = new THREE.Mesh(new THREE.BoxGeometry(.7, .06, .24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      wR.position.x = .35;
      bg.add(wL, wR);
      cg.add(bg);
      this.birds.push({ g: bg, wL, wR, cx: GC.x * .5 + (bi - 1.5) * 28, cz: GC.z * .5 - bi * 35, r: 22 + bi * 8, h: 36 + bi * 5, ph: bi * 1.5 });
    }

    [100, 150, 200, 250, 300, 350, 400].forEach(y => {
      if (-y > OB[2] + 20) {
        const disc = new THREE.Mesh(
          new THREE.CircleGeometry(.75, 16),
          toonMat(y === 150 ? 0xffffff : y === 100 ? 0xe53935 : 0x1e88e5)
        );
        disc.rotation.x = -Math.PI / 2;
        disc.position.set(0, baseTerrainY(0, -y) + .042, -y);
        cg.add(disc);
      }
    });

    for (let z = 20; z >= OB[2]; z -= 25) {
      [OB[0], OB[1]].forEach(ox => {
        const oy = baseTerrainY(ox, z);
        const st = new THREE.Mesh(new THREE.CylinderGeometry(.15, .15, 1.8, 6), toonMat(0xffffff));
        st.position.set(ox, oy + .9, z);
        st.castShadow = true;
        cg.add(st);
        const tp = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .35, 6), toonMat(0xe53935));
        tp.position.set(ox, oy + 1.7, z);
        cg.add(tp);
      });
    }
    for (let x = OB[0] + 20; x < OB[1]; x += 25) {
      const oy = baseTerrainY(x, OB[2]);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(.15, .15, 1.8, 6), toonMat(0xffffff));
      st.position.set(x, oy + .9, OB[2]);
      st.castShadow = true;
      cg.add(st);
      const tp = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .35, 6), toonMat(0xe53935));
      tp.position.set(x, oy + 1.7, OB[2]);
      cg.add(tp);
    }

    this.pinFlagGrp = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.085, .085, 8.2, 8), toonMat(0xf5f5f5));
    pole.position.set(PIN.x, 4.1, PIN.z);
    pole.castShadow = true;
    this.pinFlagGrp.add(pole);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), toonMat(0xffd54f));
    finial.position.set(PIN.x, 8.25, PIN.z);
    this.pinFlagGrp.add(finial);

    this.fg = new THREE.Group();
    this.flagGeo = new THREE.PlaneGeometry(2.6, 1.35, 8, 2);
    const fl = new THREE.Mesh(this.flagGeo, new THREE.MeshToonMaterial({ color: 0xe53935, side: THREE.DoubleSide }));
    fl.position.x = 1.3;
    fl.castShadow = true;
    this.fg.add(fl);
    this.fg.position.set(PIN.x, 7.5, PIN.z);
    this.pinFlagGrp.add(this.fg);

    const py = greenY(PIN.x, PIN.z);
    this.pinFlagGrp.position.y = py;
    cg.add(this.pinFlagGrp);

    const rim = new THREE.Mesh(new THREE.RingGeometry(.5, .64, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(PIN.x, py + .048, PIN.z);
    cg.add(rim);

    const hole = new THREE.Mesh(new THREE.CircleGeometry(.5, 24), new THREE.MeshBasicMaterial({ color: 0x0b0e0b }));
    hole.rotation.x = -Math.PI / 2;
    hole.position.set(PIN.x, py + .052, PIN.z);
    cg.add(hole);
  }

  update(animT, wm, camPos, ballPos, topView, spotView) {
    this.waterMats.forEach(m => { m.uniforms.uTime.value = animT; });

        if (this.slopeDots.length && this.slopeContext) {
      const sc = this.slopeContext;
      const slLen = Math.hypot(sc.slope.x, sc.slope.z) || 1, dotSpd = .3 + slLen * .55;
      this.slopeDots.forEach(sd => {
        const t = ((animT * dotSpd + sd.ph) % 1) - .5;
        const nx = sc.gc.x + sd.ox + sc.slope.x / slLen * t * 2.4;
        const nz = sc.gc.z + sd.oz + sc.slope.z / slLen * t * 2.4;
        sd.m.position.set(nx, greenY(nx, nz) + .09, nz);
        sd.m.material.opacity = Math.sin((t + .5) * Math.PI) * .9;
      });
    }

    if (this.flagGeo) {
      const pos = this.flagGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        pos.setZ(i, Math.sin(animT * (3 + wm * .8) - x * 2.2) * .2 * ((x + 1.3) / 2.6));
      }
      pos.needsUpdate = true;
    }

    this.birds.forEach(b => {
      const a = animT * .38 + b.ph;
      b.g.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(animT * 1.5 + b.ph) * 1.2, b.cz + Math.sin(a) * b.r);
      b.g.rotation.y = -a;
      const flap = Math.sin(animT * 9 + b.ph) * .45;
      b.wL.rotation.z = flap;
      b.wR.rotation.z = -flap;
    });

    const cx = camPos.x, cz = camPos.z, vx = ballPos.x - cx, vz = ballPos.z - cz, len2 = vx * vx + vz * vz || 1;
    this.treeMeshes.forEach(tm => {
      const u = Math.max(0, Math.min(.95, ((tm.x - cx) * vx + (tm.z - cz) * vz) / len2));
      const px = cx + vx * u, pz = cz + vz * u;
      const d2 = Math.hypot(tm.x - px, tm.z - pz);
      const nearCam = Math.hypot(tm.x - cx, tm.z - cz) < 6.5;
      const shouldFade = !topView && !spotView && (d2 < 4.8 || nearCam);
      if (shouldFade !== tm.faded) {
        tm.faded = shouldFade;
        tm.tr.material = shouldFade ? mTrunkFade : mTrunk;
        tm.c1.material = shouldFade ? mC1Fade : mC1;
        tm.c2.material = shouldFade ? mC2Fade : mC2;
        tm.c3.material = shouldFade ? mC3Fade : mC3;
        if (tm.c4) tm.c4.material = shouldFade ? mC1Fade : mC1;
      }
    });
  }
}
