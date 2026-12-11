import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import {
  R2, G, players, baseClubs, gearSets, balls, trajs, vSpins, COURSES
} from './data/courses.js';
import {
  fric, LN, dist, lie, treeR, treeAt, greenY, slopeAt
} from './engine/terrain.js';
import { tone, playCrowdCheer, ensureAudio, setMuted, isMuted } from './engine/audio.js';
import { toonMat, addOutline, mkTex, createSkyShaderMaterial } from './engine/toon.js';
import { CharacterController } from './engine/character.js';
import { CourseBuilder } from './engine/courseBuilder.js';
import { EffectsManager } from './engine/effects.js';

const $ = id => document.getElementById(id);

let clubs = baseClubs.map(c => ({ ...c }));
let C, PIN, GC, GRR, PAR, SLOPE, trees, ponds, bunk, fwr, OB;
let cur = 0, curP = 0, curB = 1, curG = 0, setupMode = 0, setupHole = 0, wm = 2, wx = 0, wz = 0;
let topView = false, spotView = false, weather = 'sun', highQuality = true;
let bestScores = {}, roundTarget = 0, roundScores = [], vsScores = [], vsUp = 0, vsRival = -1;
let rankings = [], savedName = 'あなた', swingMode = 'gauge';
let coins = 0, unlocked = ['std', 'dist', 'tour', 'spin'];

try {
  bestScores = JSON.parse(localStorage.getItem('golf3d_best') || '{}');
  rankings = JSON.parse(localStorage.getItem('golf3d_rank_v1') || '[]');
  savedName = localStorage.getItem('golf3d_name') || 'あなた';
  const sm = localStorage.getItem('golf3d_swing_mode');
  if (sm === 'gauge' || sm === 'pull') swingMode = sm;
  const c0 = +localStorage.getItem('golf3d_coins');
  if (!isNaN(c0)) coins = c0;
  const ul = JSON.parse(localStorage.getItem('golf3d_unlock') || 'null');
  if (Array.isArray(ul)) unlocked = ul;
} catch (_) {}

function saveWallet() {
  try {
    localStorage.setItem('golf3d_coins', String(coins));
    localStorage.setItem('golf3d_unlock', JSON.stringify(unlocked));
  } catch (_) {}
  $('coinHud').textContent = '🪙 ' + coins + 'G';
}

function applyGear(idx) {
  curG = idx;
  const g = gearSets[idx];
  clubs = baseClubs.map(c => ({ ...c, R: c.a === 0 ? c.R : Math.round(c.R * g.pow) }));
}

/* ---- Three.js Scene & PostProcessing ---- */
const cv = $('c'), mm = $('mm'), mc = mm.getContext('2d'), stage = $('stage'), pullCv = $('pullCv'), pullCtx = pullCv.getContext('2d');
let pull = { active: false, sx: 0, sy: 0, cx: 0, cy: 0, baseAim: 0, pow: 0, cancel: false };

const ren = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
ren.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
ren.shadowMap.enabled = true;
ren.shadowMap.type = THREE.PCFSoftShadowMap;
ren.toneMapping = THREE.ACESFilmicToneMapping;
ren.toneMappingExposure = 1.04;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7cc4f5);
scene.fog = new THREE.FogExp2(0xb2def8, .00045);

const cam = new THREE.PerspectiveCamera(55, 16 / 9, .5, 1600);
const look = new THREE.Vector3();

const composer = new EffectComposer(ren);
const renderPass = new RenderPass(scene, cam);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(800, 450), 0.28, 0.38, 0.90);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

const hemi = new THREE.HemisphereLight(0xdff4ff, 0x1d3f1a, .65);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff6dc, 1.05);
sun.position.set(-85, 145, 65);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 10;
sun.shadow.camera.far = 720;
sun.shadow.camera.left = -180;
sun.shadow.camera.right = 180;
sun.shadow.camera.top = 320;
sun.shadow.camera.bottom = -320;
sun.shadow.bias = -0.0005;
scene.add(sun);
scene.add(sun.target);

const skyMat = createSkyShaderMaterial();
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(980, 28, 18), skyMat);
scene.add(skyDome);

const clouds = new THREE.Group();
const mCloud = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
for (let i = 0; i < 16; i++) {
  const cl = new THREE.Group(), s = 1 + (i % 3) * .45;
  [[0, 0, 0, 12], [10, -2, 2, 9], [-10, -2, -1, 9], [4, 4, -2, 8], [-5, 3, 2, 7]].forEach(p => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(p[3], 10, 8), mCloud);
    m.position.set(p[0], p[1], p[2]);
    m.scale.set(1.25, .68, 1);
    cl.add(m);
  });
  cl.scale.setScalar(s);
  cl.position.set(-320 + i * 46 + (i % 2) * 25, 108 + (i % 4) * 18, -360 - (i % 6) * 70);
  clouds.add(cl);
}
scene.add(clouds);

const hillsGroup = new THREE.Group();
for (let i = 0; i < 28; i++) {
  const ang = (i / 28) * Math.PI * 2, rad = 540 + (i % 3) * 65, h = 48 + (i % 4) * 24, w = 115 + (i % 3) * 35;
  const m = new THREE.Mesh(new THREE.ConeGeometry(w, h, 10), new THREE.MeshLambertMaterial({ color: i % 2 ? 0x488855 : 0x3a704a }));
  m.position.set(Math.cos(ang) * rad, h * .4, -260 + Math.sin(ang) * rad);
  m.rotation.y = i * .7;
  m.userData.tier = 'near';
  hillsGroup.add(m);
  if (i % 2 === 0) {
    const mf = new THREE.Mesh(new THREE.ConeGeometry(w * 1.5, h * 1.65, 9), new THREE.MeshLambertMaterial({ color: 0x5f8fa8 }));
    mf.position.set(Math.cos(ang + .12) * (rad + 160), h * .65, -260 + Math.sin(ang + .12) * (rad + 160));
    mf.rotation.y = i * 1.1;
    mf.userData.tier = 'far';
    hillsGroup.add(mf);
  }
}
scene.add(hillsGroup);

/* Rain particles */
const rainGeo = new THREE.BufferGeometry(), RAIN_N = 450, rainPos = new Float32Array(RAIN_N * 6);
for (let i = 0; i < RAIN_N; i++) {
  const rx = (Math.random() - .5) * 140, ry = Math.random() * 55, rz = (Math.random() - .5) * 140;
  rainPos[i * 6] = rx; rainPos[i * 6 + 1] = ry; rainPos[i * 6 + 2] = rz;
  rainPos[i * 6 + 3] = rx - .3; rainPos[i * 6 + 4] = ry - 2.2; rainPos[i * 6 + 5] = rz;
}
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rainMesh = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xc8e6ff, transparent: true, opacity: .48 }));
rainMesh.visible = false;
scene.add(rainMesh);

function setWeather(w) {
  weather = w;
  if (w === 'sun') {
    skyMat.uniforms.uTopColor.value.setHex(0x1b66c9);
    skyMat.uniforms.uMidColor.value.setHex(0x6ec3f7);
    skyMat.uniforms.uBotColor.value.setHex(0xdff5ea);
    skyMat.uniforms.uSunColor.value.setHex(0xfff5c0);
    skyMat.uniforms.uSunGlow.value = 1.0;
    scene.fog.color.setHex(0xb2def8);
    scene.fog.density = .00045;
    sun.color.setHex(0xfff6dc);
    sun.intensity = 1.05;
    hemi.intensity = .65;
    rainMesh.visible = false;
  } else if (w === 'eve') {
    skyMat.uniforms.uTopColor.value.setHex(0x47346b);
    skyMat.uniforms.uMidColor.value.setHex(0xe87d52);
    skyMat.uniforms.uBotColor.value.setHex(0xffc785);
    skyMat.uniforms.uSunColor.value.setHex(0xff9442);
    skyMat.uniforms.uSunGlow.value = 1.3;
    scene.fog.color.setHex(0xe89568);
    scene.fog.density = .00082;
    sun.color.setHex(0xff9648);
    sun.intensity = .92;
    hemi.intensity = .55;
    rainMesh.visible = false;
  } else {
    skyMat.uniforms.uTopColor.value.setHex(0x3a4b5c);
    skyMat.uniforms.uMidColor.value.setHex(0x5d7285);
    skyMat.uniforms.uBotColor.value.setHex(0x889cab);
    skyMat.uniforms.uSunGlow.value = 0.0;
    scene.fog.color.setHex(0x5c7185);
    scene.fog.density = .0015;
    sun.color.setHex(0xb8cbe0);
    sun.intensity = .58;
    hemi.intensity = .58;
    rainMesh.visible = true;
  }
  document.querySelectorAll('#weatherCfg button').forEach(b => b.classList.toggle('on', b.dataset.w === w));
}

/* ---- Ball, Aim Guides, Managers ---- */
const texBall = mkTex(128, 128, (ctx, w, h) => {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(185,198,212,.58)';
  for (let y = 6; y < h; y += 12) {
    for (let x = (y % 24 ? 6 : 12); x < w; x += 12) {
      ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 6.28); ctx.fill();
    }
  }
}, 1, 1);

const ball = new THREE.Mesh(
  new THREE.SphereGeometry(.7, 22, 18),
  new THREE.MeshPhongMaterial({ map: texBall, color: 0xffffff, shininess: 140, specular: 0xffffff })
);
ball.castShadow = true;
addOutline(ball, 1.07);

const shadow = new THREE.Mesh(
  new THREE.CircleGeometry(.68, 16),
  new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: .34 })
);
shadow.rotation.x = -Math.PI / 2;
scene.add(ball, shadow);

const hm = new THREE.Mesh(new THREE.SphereGeometry(1.15, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff2d2d }));
hm.visible = false;
scene.add(hm);

const landRing = new THREE.Mesh(
  new THREE.RingGeometry(1.1, 1.8, 28),
  new THREE.MeshBasicMaterial({ color: 0xffee58, side: THREE.DoubleSide, transparent: true, opacity: .88 })
);
landRing.rotation.x = -Math.PI / 2;
landRing.visible = false;
scene.add(landRing);

const GHOST_N = 160;
const gp = new THREE.BufferGeometry();
gp.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GHOST_N * 3), 3));
const line = new THREE.Line(gp, new THREE.LineBasicMaterial({ color: 0xffee58 }));
line.frustumCulled = false;
scene.add(line);

const pgp = new THREE.BufferGeometry();
pgp.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GHOST_N * 3), 3));
const puttLine = new THREE.Line(pgp, new THREE.LineBasicMaterial({ color: 0x40e0ff }));
puttLine.frustumCulled = false;
puttLine.visible = false;
scene.add(puttLine);

const charCtrl = new CharacterController(scene);
const courseBuilder = new CourseBuilder(scene, hillsGroup);
const fx = new EffectsManager(scene, stage, cam);

function rs() {
  const w = stage.clientWidth;
  const h = innerWidth < 640 ? Math.min(Math.round(innerHeight * .48), Math.round(w * .92)) : Math.round(w * .54);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ren.setPixelRatio(dpr);
  ren.setSize(w, h, false);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  bloomPass.resolution.set(w, h);
  cv.style.height = h + 'px';
  pullCv.width = Math.round(w * dpr);
  pullCv.height = Math.round(h * dpr);
  pullCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
}
addEventListener('resize', rs);
rs();

/* ---- Game State ---- */
let s, trailTick = 0, animT = 0, camFov = 55, camShake = 0, scoreSaved = false;
const swingState = { swingTime: -1, swingDur: .85, swingPow: .8, justFlash: 0 };
let landSpot = { x: 0, y: 0, z: -150 }, powerStock = 2, flyTime = 0, puttScale = 40, roundRewarded = false;
let flyover = { active: false, t: 0, dur: 2.4 };
let ovCam = { x: 0, z: -150, zoom: 120 };

function build(i) {
  cur = i;
  C = COURSES[i];
  PIN = C.pin; GC = C.gc; GRR = C.gr; PAR = C.par; SLOPE = C.slope;
  trees = C.trees; ponds = C.ponds; bunk = C.bk; fwr = C.fw; OB = C.ob;
  courseBuilder.build(C, i, sun, highQuality);
}

function clampOv() {
  const minX = OB[0] - 35, maxX = OB[1] + 35, minZ = OB[2] - 35, maxZ = 40;
  ovCam.x = Math.max(minX, Math.min(maxX, ovCam.x));
  ovCam.z = Math.max(minZ, Math.min(maxZ, ovCam.z));
  ovCam.zoom = Math.max(42, Math.min(360, ovCam.zoom));
}

function fitOv() {
  ovCam.x = (s.b.x + PIN.x) * .5;
  ovCam.z = (s.b.z + PIN.z) * .5;
  ovCam.zoom = Math.max(85, Math.min(320, dpin() * .72));
  clampOv();
}

function cancelSwing() {
  if (s && (s.ph === 'pow' || s.ph === 'acc' || s.ph === 'pull')) {
    if (s.ph === 'pull') s.aim = pull.baseAim;
    s.ph = 'aim';
    s.pw = 0;
    pull.active = false;
  }
}

let cadTimer = null;
function caddieSay(txt) {
  const el = $('caddie');
  if (!el) return;
  el.textContent = '🧢 キャディ: ' + txt;
  el.classList.remove('hide');
  clearTimeout(cadTimer);
  cadTimer = setTimeout(() => el.classList.add('hide'), 4200);
}

function showHoleBanner() {
  const b = $('holeBanner');
  b.textContent = `HOLE ${cur + 1}  •  PAR ${PAR}  •  ${Math.round(dpin())}Y`;
  b.animate([
    { opacity: 0, transform: 'translate(-50%,-50%) scale(.9)' },
    { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: .15 },
    { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: .8 },
    { opacity: 0, transform: 'translate(-50%,-55%) scale(1.04)' }
  ], { duration: 2200, easing: 'ease-out' });
}

function popup(t) {
  if (!t) return;
  const e = $('pop');
  e.textContent = t;
  e.animate([
    { opacity: 0, transform: 'translate(-50%,8px) scale(.85)' },
    { opacity: 1, transform: 'translate(-50%,0) scale(1.2)', offset: .12 },
    { opacity: .9, transform: 'translate(-50%,-6px) scale(1)', offset: .35 },
    { opacity: .48, transform: 'translate(-50%,-22px) scale(.98)', offset: .72 },
    { opacity: 0, transform: 'translate(-50%,-44px) scale(.95)' }
  ], { duration: 2400, easing: 'ease-out' });
}

function skipFlyover() {
  if (!flyover.active) return;
  flyover.active = false;
  $('flyoverTip').hidden = true;
  if (s && s.ph === 'flyover') s.ph = 'aim';
  ui();
}

function init(quiet = false) {
  const w = 1 + Math.floor(Math.random() * 5) + (cur === 15 ? 3 : 0), a = Math.random() * 6.28;
  wm = w; wx = w * Math.sin(a); wz = -w * Math.cos(a);
  if (courseBuilder.fg) courseBuilder.fg.rotation.y = Math.atan2(-wz, wx);
  pull.active = false; spotView = false; topView = false;
  $('spotBtn').classList.remove('on');
  $('vbtn').classList.remove('on');
  $('vbtn').textContent = '🔭 俯瞰';
  $('ovBar').hidden = true;
  cv.classList.remove('ov-grab');

  s = {
    b: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, last: { x: 0, z: 0 },
    n: 0, ph: quiet ? 'aim' : 'flyover', club: 0, ball: curB, traj: 1, vSpin: 1, spin: 0, aim: 0,
    g: 0, t: 0, pw: 0, m: 0, mdir: -1, accLap: 0, lat: { x: 0, z: 0 },
    msg: swingMode === 'pull' ? 'ティーショット。画面を下へ引っ張って離そう！' : 'ティーショット。風と高低差を読んで狙いを決めよう。',
    cdir: { x: 0, z: -1 }, treeCd: 0, pinCd: 0, spUsed: false, spOn: false, pwrOn: false,
    justTrail: 0, missPose: false, happyPose: false
  };
  swingState.swingTime = -1;
  swingState.justFlash = 0;
  flyTime = 0; camFov = 55; camShake = 0;
  if (cam.fov !== 55) { cam.fov = 55; cam.updateProjectionMatrix(); }
  fx.clearTrail();
  auto();
  ui();

  if (!quiet) {
    flyover = { active: true, t: 0, dur: 2.3 };
    $('flyoverTip').hidden = false;
    showHoleBanner();
    const dh = Math.round((greenY(PIN.x, PIN.z) - greenY(0, 0)) * 1.09);
    if (wm >= 5) caddieSay(`風速${wm}mで強いよ！風に流される分も計算しよう！`);
    else if (dh >= 4) caddieSay(`打ち上げ${dh}yだね。少し大きめのクラブが安心かも！`);
    else if (dh <= -4) caddieSay(`打ち下ろし${Math.abs(dh)}y！飛びすぎに気をつけて！`);
    else caddieSay('ナイスコース！ジャストインパクトを狙っていこう！');
  } else {
    flyover.active = false;
    $('flyoverTip').hidden = true;
  }
}

const dpin = () => dist(s.b.x, s.b.z, PIN);

function auto() {
  const d = dpin();
  s.aim = Math.atan2(PIN.x - s.b.x, -(PIN.z - s.b.z));
  s.spin = 0;
  $('sp').value = 0;
  if (lie(s.b.x, s.b.z) === 'green') {
    s.club = clubs.length - 1;
    puttScale = d < 8 ? 15 : d < 18 ? 25 : 40;
    return;
  }
  s.club = (s.b.x === 0 && s.b.z === 0 ? 0 : 1);
  for (const i of [5, 4, 3, 2, 1]) {
    if (clubs[i].R >= d) { s.club = i; break; }
  }
}

function startRound(cnt, isVs = false) {
  roundTarget = cnt;
  roundScores = [];
  vsScores = [];
  vsUp = 0;
  roundRewarded = false;
  vsRival = isVs ? ((curP + 1) % players.length) : -1;
  powerStock = (cnt === 18 ? 6 : 2);
  build(0);
  init();
  $('cfgPanel').hidden = true;
  $('cbtn').classList.remove('on');
}

function ui() {
  const canChgPl = s.n === 0 && (s.ph === 'aim' || s.ph === 'flyover') && (!roundTarget || cur === 0);
  const canChgBl = canChgPl;
  const mk = (id, arr, k, pre) => {
    $(id).innerHTML = '';
    arr.forEach((c, i) => {
      const b = document.createElement('button');
      b.textContent = (pre ? (i + 1) + ' ' : '') + (c.n);
      if ((k === 'co' ? cur : k === 'pl' ? curP : s[k]) === i) b.className = 'on';
      if (k === 'pl') b.disabled = !canChgPl;
      else if (k === 'ball') b.disabled = !canChgBl || !unlocked.includes(c.id);
      else if (k !== 'co' && topView) b.disabled = true;
      b.onclick = () => {
        if (k === 'co') {
          roundTarget = 0; vsRival = -1; powerStock = 2; roundScores = [];
          build(i); init(); $('cfgPanel').hidden = true; $('cbtn').classList.remove('on');
        } else if (topView) return;
        else if (k === 'pl' && canChgPl) { curP = i; charCtrl.build(i); ui(); }
        else if (k === 'ball' && canChgBl) { curB = i; s.ball = i; ui(); }
        else if (k !== 'pl' && k !== 'co' && k !== 'ball' && (s.ph === 'aim' || (k === 'vSpin' && (s.ph === 'pow' || s.ph === 'acc')))) {
          s[k] = i;
          if (k === 'club') {
            const h = clubHint();
            if (h) s.msg = h;
            if (clubs[i].a === 0) puttScale = dpin() < 8 ? 15 : dpin() < 18 ? 25 : 40;
          }
          ui();
        }
        b.blur();
      };
      $(id).appendChild(b);
    });
  };
  mk('pl', players, 'pl');
  mk('co', COURSES, 'co');
  mk('cl', clubs, 'club');
  mk('bl', balls, 'ball');
  mk('tj', trajs, 'traj');
  mk('spinBtnRow', vSpins, 'vSpin');

  document.querySelectorAll('#swingModeCfg button').forEach(b => b.classList.toggle('on', b.dataset.mode === swingMode));
  document.querySelectorAll('#gfxCfg button').forEach(b => b.classList.toggle('on', b.dataset.q === (highQuality ? 'high' : 'lite')));
  document.querySelectorAll('#weatherCfg button').forEach(b => b.classList.toggle('on', b.dataset.w === weather));
  $('r3btn').classList.toggle('on', roundTarget === 3 && vsRival < 0);
  $('r18btn').classList.toggle('on', roundTarget === 18 && vsRival < 0);
  $('vs3btn').classList.toggle('on', vsRival >= 0);
  $('r1btn').classList.toggle('on', roundTarget === 0);
  $('pinfo').textContent = players[curP].skill + ' / 装備ギア: ' + gearSets[curG].n;
  $('just').style.width = (effJust() * 100) + '%';
  $('spbtn').textContent = '⚡ ' + players[curP].spName;
  $('spbtn').classList.toggle('on', s.spOn);
  $('spbtn').disabled = topView || s.spUsed || s.ph !== 'aim';
  $('pwbtn').textContent = `💪 パワー(${powerStock})`;
  $('pwbtn').classList.toggle('on', s.pwrOn);
  $('pwbtn').disabled = topView || (powerStock <= 0 && !s.pwrOn) || s.ph !== 'aim' || clubs[s.club].a === 0;
  $('al').disabled = topView; $('ar').disabled = topView; $('sp').disabled = topView; $('go').disabled = topView;
  $('spv').textContent = s.spin; $('wm').textContent = wm;
  $('cn').textContent = (roundTarget && vsRival < 0 ? `${roundTarget}H ` : '') + `H${cur + 1} P${PAR} • ${s.n}打`;
  if (vsRival >= 0) {
    const vsTxt = vsUp === 0 ? 'ALL SQ' : (vsUp > 0 ? `${vsUp} UP` : `${Math.abs(vsUp)} DN`);
    $('vsHud').textContent = `⚔️ vs${players[vsRival].n.slice(2)}: ${vsTxt}`;
    $('vsHud').hidden = false;
  } else {
    $('vsHud').hidden = true;
  }
  saveWallet();
}

function effJust() {
  const P = players[curP], Gset = gearSets[curG], l = lie(s.b.x, s.b.z), onTee = s.b.x === 0 && s.b.z === 0;
  let m = Gset.just * (s.pwrOn ? .75 : 1);
  if (s.club === 0 && !onTee) m *= l === 'bunker' ? .28 : l === 'rough' ? .35 : .45;
  else if (l === 'bunker') m *= s.club <= 1 ? .4 : s.club <= 3 ? .7 : s.club === 5 ? 1.15 : 1;
  else if (l === 'rough') m *= s.club <= 1 ? .65 : s.club === 2 ? 1.05 : s.club === 3 ? .85 : 1;
  return P.just * m;
}

function clubHint() {
  const l = lie(s.b.x, s.b.z), onTee = s.b.x === 0 && s.b.z === 0;
  if (s.club === 0 && !onTee) return '⚠ 直ドラ! ジャスト狭め(成功でスーパー直ドラ / ミスでチョロ)';
  if (l === 'bunker' && s.club <= 1) return '⚠ バンカーからウッドは超シビア!';
  if (l === 'bunker' && s.club === 5) return '✨ SWはバンカー得意!';
  if (l === 'rough' && s.club === 2) return '✨ UTはラフに強い!';
  return '';
}

function lieFactor(l) {
  const P = players[curP];
  const rf = weather === 'rain' ? .94 : 1;
  if (l === 'bunker') return (s.club === 5 ? Math.min(.95, P.bunk + .1) : s.club <= 1 ? P.bunk * .82 : P.bunk) * rf;
  if (l === 'rough') return (s.club === 2 ? Math.min(.98, P.rough + .09) : P.rough) * rf;
  return rf;
}

function getSlopeLie() {
  if (s.b.x === 0 && s.b.z === 0) return { ud: 0, sd: 0 };
  const sl = slopeAt(s.b.x, s.b.z), d = { x: Math.sin(s.aim), z: -Math.cos(s.aim) }, r = { x: Math.cos(s.aim), z: Math.sin(s.aim) };
  return { ud: -(sl.gx * d.x + sl.gz * d.z), sd: sl.gx * r.x + sl.gz * r.z };
}

function launch(q, e, th, rnd, spActive, pwrActive, angOv) {
  const c = clubs[s.club], bl = balls[s.ball], P = players[curP];
  const spPow = (spActive && curP === 0) ? 1.15 : 1, pwBoost = pwrActive ? 1.12 : 1, pPow = c.a === 0 ? 1 : P.pow * spPow * pwBoost;
  if (c.a === 0) {
    const v = Math.sqrt(2 * 3.2 * puttScale * q);
    return { x: v * Math.sin(th), y: 0, z: -v * Math.cos(th) };
  }
  const lieSl = rnd ? getSlopeLie() : { ud: 0, sd: 0 };
  const baseA = Math.min(c.a * trajs[s.traj].m, 70) * R2;
  const topMul = (rnd && vSpins[s.vSpin].id === 'top' && angOv === undefined) ? .74 : 1;
  let a = angOv !== undefined ? angOv * R2 : Math.max(.08, baseA * topMul + lieSl.ud * .45);
  let t2 = th + lieSl.sd * .22;
  if (rnd && e >= effJust()) {
    if (angOv === undefined) a = Math.max(.06, a + (Math.random() - .5) * e * .9 * P.err);
    t2 += (Math.random() - .5) * e * .7 * P.err;
  }
  const v = Math.sqrt(c.R * pPow * G / Math.sin(2 * baseA)) * 1.08 * Math.sqrt(q * bl.d);
  return { x: v * Math.cos(a) * Math.sin(t2), y: v * Math.sin(a), z: -v * Math.cos(a) * Math.cos(t2) };
}

const latv = (th, spActive) => {
  const c = clubs[s.club];
  if (c.a === 0) return { x: 0, z: 0 };
  const la = s.spin * 1.7 * balls[s.ball].c * players[curP].spin * gearSets[curG].spin * ((spActive && curP === 1) ? 1.6 : 1) * Math.min(1, c.R / 200);
  return { x: la * Math.cos(th), z: la * Math.sin(th) };
};

function fly(p, v, dt, l, useWind = true) {
  const wx2 = useWind ? wx : 0, wz2 = useWind ? wz : 0;
  v.x += (wx2 * .25 - .06 * v.x + l.x) * dt;
  v.z += (wz2 * .25 - .06 * v.z + l.z) * dt;
  v.y -= (G + .03 * v.y) * dt;
  p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
}

function ghost() {
  const c = clubs[s.club], P = gp.attributes.position.array, PP = pgp.attributes.position.array;
  const b = s.b, l = lie(b.x, b.z), pq = (s.ph === 'pull' ? (pull.cancel ? .05 : Math.max(.05, pull.pow)) : 1);
  hm.visible = false; landRing.visible = false; puttLine.visible = false;
  if (c.a === 0) {
    const effFric = fric[l] / (l === 'bunker' ? 1 : balls[s.ball].r) * (weather === 'rain' ? 1.18 : 1);
    const v0 = Math.sqrt(2 * 3.2 * puttScale * pq);
    let vx = v0 * Math.sin(s.aim), vz = -v0 * Math.cos(s.aim), px = b.x, pz = b.z;
    const pts = [[px, pz]];
    for (let i = 0; i < 140; i++) {
      const dt = .025, sp = Math.hypot(vx, vz);
      if (sp < .35) break;
      if (lie(px, pz) === 'green') { vx += SLOPE.x * dt; vz += SLOPE.z * dt; }
      const ns = Math.max(0, sp - effFric * dt), k = sp ? ns / sp : 0;
      vx *= k; vz *= k; px += vx * dt; pz += vz * dt; pts.push([px, pz]);
    }
    for (let i = 0; i < GHOST_N; i++) {
      const idx = Math.min(pts.length - 1, Math.floor(i * (pts.length - 1) / (GHOST_N - 1)));
      P[i * 3] = pts[idx][0]; P[i * 3 + 1] = greenY(pts[idx][0], pts[idx][1]) + .28; P[i * 3 + 2] = pts[idx][1];
    }
    landSpot = { x: px, y: greenY(px, pz), z: pz };
    landRing.position.set(px, landSpot.y + .08, pz);
    landRing.visible = true;

    const vd = Math.min(v0, Math.sqrt(2 * effFric * Math.max(1, dpin()) * 1.04));
    let vx2 = vd * Math.sin(s.aim), vz2 = -vd * Math.cos(s.aim), px2 = b.x, pz2 = b.z;
    const pts2 = [[px2, pz2]];
    for (let i = 0; i < 140; i++) {
      const dt = .025, sp = Math.hypot(vx2, vz2);
      if (sp < .35) break;
      if (lie(px2, pz2) === 'green') { vx2 += SLOPE.x * dt; vz2 += SLOPE.z * dt; }
      const ns = Math.max(0, sp - effFric * dt), k = sp ? ns / sp : 0;
      vx2 *= k; vz2 *= k; px2 += vx2 * dt; pz2 += vz2 * dt; pts2.push([px2, pz2]);
    }
    for (let i = 0; i < GHOST_N; i++) {
      const idx = Math.min(pts2.length - 1, Math.floor(i * (pts2.length - 1) / (GHOST_N - 1)));
      PP[i * 3] = pts2[idx][0]; PP[i * 3 + 1] = greenY(pts2[idx][0], pts2[idx][1]) + .32; PP[i * 3 + 2] = pts2[idx][1];
    }
    pgp.attributes.position.needsUpdate = true;
    puttLine.visible = true;
  } else {
    const f = lieFactor(l) * pq, v = launch(f, 0, s.aim, false, s.spOn, s.pwrOn), p = { x: b.x, y: greenY(b.x, b.z), z: b.z }, lv = latv(s.aim, s.spOn);
    let done = false, hitTree = false;
    for (let i = 0; i < GHOST_N; i++) {
      if (!done) {
        fly(p, v, .025, lv, false);
        const gy2 = greenY(p.x, p.z);
        if (i > 2) {
          const t = treeAt(p.x, p.y - gy2, p.z);
          if (t && (p.x - t[0]) * v.x + (p.z - t[1]) * v.z < 0) {
            done = true; hitTree = true; hm.position.set(p.x, p.y + .5, p.z); hm.visible = true;
          } else if (p.y <= gy2) {
            p.y = gy2; done = true;
          }
        }
      }
      P[i * 3] = p.x; P[i * 3 + 1] = p.y + .3; P[i * 3 + 2] = p.z;
    }
    landSpot = { x: p.x, y: greenY(p.x, p.z), z: p.z };
    if (!hitTree) { landRing.position.set(p.x, landSpot.y + .08, p.z); landRing.visible = true; }
  }
  gp.attributes.position.needsUpdate = true;
}

function press() {
  if (flyover.active) { skipFlyover(); return; }
  if (topView) return;
  if (!$('scModal').hidden || !$('rkModal').hidden || !$('setupModal').hidden || !$('shopModal').hidden) return;
  if (s.ph === 'done') {
    if (roundTarget) {
      if (roundScores.length <= cur) {
        roundScores.push(s.n);
        if (vsRival >= 0) {
          const rPar = PAR, rSkill = vsRival === 2 ? 0 : vsRival === 1 ? 0 : .2;
          const rScore = Math.max(1, rPar + Math.round((Math.random() - .48 + rSkill) * 1.6));
          vsScores.push(rScore);
          if (s.n < rScore) vsUp++; else if (s.n > rScore) vsUp--;
        }
      }
      if (cur < roundTarget - 1) { build(cur + 1); init(); return; }
      showScorecard();
      return;
    }
    return init();
  }
  if (s.ph === 'aim') {
    if (swingMode === 'pull') { s.msg = '画面を下へ引っ張って離すとショット！'; ui(); return; }
    s.ph = 'pow'; s.g = 0; s.t = 0;
    s.msg = clubs[s.club].a === 0 ? 'パット：距離ゲージで押して打つ！' : 'パワーを決める位置でクリック';
    ui();
  } else if (s.ph === 'pow') {
    s.pw = Math.max(s.g, .05);
    if (clubs[s.club].a === 0) { fire(0); return; }
    if (s.spOn && curP === 2) { fire(0); return; }
    s.m = s.pw; s.mdir = -1; s.accLap = 0; s.ph = 'acc';
  } else if (s.ph === 'acc') {
    fire(s.m);
  }
}

function firePull(pow) {
  s.pw = Math.max(.05, Math.min(1, pow));
  if (clubs[s.club].a === 0) { fire(0); return; }
  const jw = effJust(), onTee = s.b.x === 0 && s.b.z === 0, l = lie(s.b.x, s.b.z);
  let mVal = 0;
  if (!(s.spOn && curP === 2)) {
    if (s.club === 0 && !onTee) mVal = Math.random() < Math.min(.85, jw * 10) ? jw * .4 : jw * 2.2;
    else if (l === 'bunker' && s.club <= 1) mVal = Math.random() < .5 ? jw * .4 : jw * 2.0;
    else mVal = Math.min(jw * .6, Math.random() * jw * .55);
  }
  fire(mVal);
}

function setSwingMode(mode) {
  swingMode = mode;
  try { localStorage.setItem('golf3d_swing_mode', mode); } catch (_) {}
  if (s && (s.ph === 'pow' || s.ph === 'acc' || s.ph === 'pull')) {
    if (s.ph === 'pull') s.aim = pull.baseAim;
    s.ph = 'aim'; s.pw = 0; pull.active = false;
  }
  if (s && s.ph === 'aim') {
    s.msg = mode === 'pull' ? 'ひっぱりモード：画面を下へ引っ張って離そう！' : 'ゲージモード：狙い・打点・曲げを決めて打とう。';
  }
  ui();
  if (!$('setupModal').hidden) renderSetup();
}

function fire(mVal) {
  spotView = false;
  $('spotBtn').classList.remove('on');
  const c = clubs[s.club], l = lie(s.b.x, s.b.z), bl = balls[s.ball], PL = players[curP];
  const spActive = s.spOn, pwrActive = s.pwrOn, onTee = s.b.x === 0 && s.b.z === 0, jw = effJust();
  if (spActive) { s.spUsed = true; s.spOn = false; fx.sfxPop('⚡ ' + PL.spName, '#ffd54f', 50, 24); }
  if (pwrActive) { powerStock = Math.max(0, powerStock - 1); s.pwrOn = false; fx.sfxPop('💪 POWER SHOT!', '#ff5252', 50, 20); }
  const isNeg = mVal < 0, nice = !isNeg && mVal < jw, e = nice ? 0 : (isNeg ? Math.abs(mVal) + .14 : mVal);
  let f = nice ? 1 : (isNeg ? Math.max(.5, .72 - Math.abs(mVal)) : 1 - Math.min(e, 1) * .7 * PL.err);
  f *= lieFactor(l);

  let angOv, specMsg = '', bigMiss = !nice && (isNeg || mVal >= Math.max(.13, jw * 2.5)), choro = false, supa = false;
  if (s.club === 0 && !onTee) {
    if (nice) {
      f *= 1.12; supa = true; fx.sfxPop('スーパー直ドラ！！！', '#ffd54f', 50, 31);
      fx.spawnBurst(s.b.x, greenY(s.b.x, s.b.z) + .4, s.b.z, 0xffd54f, 22, 11);
      specMsg = 'スーパー直ドラ！！！ 完璧なクリーンヒット！';
    } else if (isNeg || mVal >= (l === 'fair' ? jw * 2.1 : jw * 1.4)) {
      choro = true; f = .16; angOv = 3.5; fx.sfxPop('チョロ！', '#ff7043', 50, 35);
      specMsg = 'チョロ！ 直ドラはシビアだ…';
    } else {
      f *= .88; fx.sfxPop('ヒヤッ…', '#ffcc80', 50, 36);
    }
  } else if (s.club === 1) {
    if (nice && !onTee) {
      supa = true;
      if (l === 'bunker') { f *= 1.1; fx.sfxPop('神スプーン！！！', '#ffd54f', 50, 31); }
      else { f *= 1.05; fx.sfxPop('ナイススプーン！！', '#80deea', 50, 33); }
      specMsg = l === 'bunker' ? '神スプーン！！！ バンカーから豪快ショット！' : 'ナイススプーン！！';
    } else if (bigMiss || (l !== 'fair' && !onTee && !nice && mVal >= jw * 1.8)) {
      choro = true; f = l === 'bunker' ? .2 : l === 'rough' ? .25 : .22; angOv = l === 'fair' ? 4 : 6;
      fx.sfxPop(l === 'fair' ? 'チョロ！' : 'ダフッ！', '#ff7043', 50, 35);
      specMsg = (l === 'fair' ? 'チョロ！' : 'ダフッ！') + ' ミスショット…';
    }
  } else if (s.club === 2) {
    if (nice && l === 'rough') { f *= 1.08; supa = true; fx.sfxPop('UTラフ粉砕！！', '#a5d6a7', 50, 33); specMsg = 'UTラフ粉砕！！ 深い芝をぶち抜いた！'; }
    else if (nice && l === 'bunker') { f *= 1.06; supa = true; fx.sfxPop('スーパーUT脱出！', '#ffe082', 50, 33); specMsg = 'スーパーUT脱出！'; }
    else if (bigMiss) {
      if (l === 'rough' || l === 'bunker') {
        choro = true; f = .28; angOv = 7;
        fx.sfxPop(l === 'bunker' ? '砂に刺さった！' : '芝に食われた！', '#ff8a65', 50, 35);
        specMsg = l === 'bunker' ? '砂に刺さった！' : '芝に食われた！';
      } else {
        f *= .68; angOv = 7; fx.sfxPop('トップ！', '#ff8a65', 50, 35); specMsg = 'トップ！ 低い弾道で転がった…';
      }
    }
  } else if (s.club === 3) {
    if (nice && (l === 'rough' || l === 'bunker')) { f *= 1.05; supa = true; fx.sfxPop('ナイスリカバリー！', '#81c784', 50, 33); specMsg = 'ナイスリカバリー！'; }
    else if (bigMiss) {
      if (l === 'bunker') { choro = true; f = .22; angOv = 8; fx.sfxPop('ザックリ！', '#ff7043', 50, 35); specMsg = 'ザックリ！ バンカーに捕まった…'; }
      else { f *= .45; angOv = 9; fx.sfxPop('ダフッ！', '#ff8a65', 50, 35); specMsg = 'ダフッ！ 手前を叩いた…'; }
    }
  } else if (s.club === 4 || s.club === 5) {
    if (nice && l === 'bunker') {
      supa = true; fx.sfxPop(s.club === 5 ? 'スーパーバンカー！！' : 'ナイスアウト！！', '#ffe082', 50, 33);
      fx.spawnBurst(s.b.x, greenY(s.b.x, s.b.z) + .3, s.b.z, 0xffe082, 16, 9);
      specMsg = 'ナイスバンカー脱出！！';
    } else if (nice && dpin() < 85) {
      supa = true; fx.sfxPop('ビタ寄せ！！！', '#ffd54f', 50, 33); specMsg = 'ビタ寄せ！！！ ピンそば狙い！';
    } else if (bigMiss) {
      if (l === 'bunker') {
        if (isNeg) { choro = true; f = .22; angOv = 22; fx.sfxPop('砂から出ない！', '#ff7043', 50, 35); specMsg = '砂から出ない！'; }
        else { f *= 1.28; angOv = 15; fx.sfxPop('ホームラン！', '#ff5252', 50, 35); specMsg = 'ホームラン！ バンカーから飛びすぎた…'; }
      } else {
        f *= .35; angOv = 14; fx.sfxPop('ザックリ！', '#ff8a65', 50, 35); specMsg = 'ザックリ！ 飛ばない…';
      }
    }
  } else if (c.a === 0) {
    fx.sfxPop('ﾅｲｽﾀｯﾁ!', '#a5d6a7', 50, 35);
    specMsg = 'パッティング！';
  }

  const vsId = vSpins[s.vSpin].id;
  s.v = launch(s.pw * f, e, s.aim, true, spActive, pwrActive, angOv);
  s.lat = choro ? { x: 0, z: 0 } : latv(s.aim, spActive);
  s.b.y = greenY(s.b.x, s.b.z);
  s.last = { x: s.b.x, z: s.b.z };
  s.n++; s.ph = 'fly'; flyTime = 0; s.hit = false; s.bounced = c.a === 0; s.air = c.a > 0; s.treeCd = 0; s.pinCd = 0;
  s.justTrail = (c.a > 0 && nice) ? (vsId === 'back' ? 2 : vsId === 'top' ? 3 : 1) : 0;
  s.missPose = (choro || bigMiss); s.happyPose = false;

  swingState.swingTime = 0; swingState.swingPow = s.pw;
  fx.clearTrail();

  if (nice && c.a > 0) {
    swingState.justFlash = supa ? .85 : .55;
    camFov = 61;
    camShake = supa ? .42 : .24;
    $('flashOv').animate([{ opacity: .55 }, { opacity: 0 }], { duration: 240, easing: 'ease-out' });
    const sl = $('speedLines');
    sl.hidden = false;
    const sa = sl.animate([{ opacity: .9 }, { opacity: 0 }], { duration: 380, easing: 'ease-out' });
    sa.onfinish = () => { sl.hidden = true; };
    if (!specMsg) fx.sfxPop('✨ JUST IMPACT!! ✨', '#ffeb3b', 50, 27);
  }
  if (l === 'fair' && c.a > 13 && !choro) {
    fx.spawnBurst(s.b.x, greenY(s.b.x, s.b.z) + .15, s.b.z, 0x4db840, 8, 6);
  }
  if (l === 'bunker') {
    fx.spawnBurst(s.b.x, greenY(s.b.x, s.b.z) + .2, s.b.z, 0xe6d39a, 14, 8);
    fx.sfxPop3D('ｻﾞｻﾞｯ!', '#f5d77f', s.b.x, greenY(s.b.x, s.b.z) + 1, s.b.z);
    tone('bunker');
  }

  const spSpin = (spActive && curP === 1) ? 1.8 : 1;
  const spinMult = bl.c * PL.spin * gearSets[curG].spin * spSpin;
  let ret = trajs[s.traj].r * bl.r * (weather === 'rain' ? .75 : 1), lbl = '';
  if (choro) { ret = .45; }
  else if (vsId === 'back' && c.a >= 19) {
    if (nice && spinMult >= .95) { ret = -.62 * Math.min(1.45, spinMult); lbl = '🔥 スーパーバックスピン!!'; }
    else { ret = -.26; lbl = 'ｷｭｷｭｯ! バックスピン!'; }
  } else if (vsId === 'top' && c.a > 0) {
    ret = nice ? .88 : .68; lbl = nice ? '⚡ スーパートップスピン!!' : 'コロコロ… トップスピン!';
  } else if (spinMult > 1.05 && s.traj === 2 && c.a >= 38) {
    ret = -(spActive && curP === 1 ? .24 : .12); lbl = 'ｷｭｷｭｯ! バックスピン!';
  } else if (ret < .2) { lbl = 'ピタッ! ストップ!'; }
  else if (ret > .5) { lbl = 'コロコロ… ラン!'; }

  s.ret = ret; s.lbl = lbl;
  s.msg = specMsg || (c.a === 0 ? 'カップを狙え！' : nice ? 'ナイスショット!' : (isNeg ? 'ミスショット! ' : 'ずれ' + Math.round(e * 100) + '% ') + '(飛距離' + Math.round(f * 100) + '%)');

  if (c.a === 0) { fx.sfxPop3D('ｺﾂﾝ♪', '#e8f5e9', s.b.x, greenY(s.b.x, s.b.z) + .8, s.b.z); tone('just_putt'); }
  else if (choro || bigMiss) { if (choro) fx.sfxPop3D('ｺﾛｺﾛ…', '#ffab91', s.b.x, greenY(s.b.x, s.b.z) + .7, s.b.z); tone('miss'); }
  else if (s.club <= 1) { fx.sfxPop3D(nice ? 'ｶｷｰﾝ!!' : 'ｶｯ!', '#ffe082', s.b.x, greenY(s.b.x, s.b.z) + 1.5, s.b.z); tone(nice ? 'super' : 'driver'); }
  else { fx.sfxPop3D(nice ? 'ｽﾊﾟｯ!' : 'ﾍﾟｼｯ!', '#ffffff', s.b.x, greenY(s.b.x, s.b.z) + 1.3, s.b.z); tone(nice ? 'super' : 'iron'); }
  ui();
}

function reset(msg) {
  swingState.swingTime = -1; s.n++; s.missPose = true;
  if (s.n >= 10) {
    s.ph = 'done'; s.b = { x: s.last.x, y: 0, z: s.last.z }; s.v = { x: 0, y: 0, z: 0 };
    s.msg = msg + ' — 10打でギブアップ。クリックで次へ'; ui(); return;
  }
  s.b = { x: s.last.x, y: 0, z: s.last.z }; s.v = { x: 0, y: 0, z: 0 }; s.ph = 'aim';
  auto(); s.msg = msg; caddieSay('ドンマイ！気を取り直して次いこう！'); ui();
}

function land() {
  swingState.swingTime = -1; const b = s.b; s.v = { x: 0, y: 0, z: 0 }; b.y = 0;
  const t = treeAt(b.x, 0, b.z);
  if (t) { const d = Math.hypot(b.x - t[0], b.z - t[1]) || 1; b.x = t[0] + (b.x - t[0]) / d * 1.4; b.z = t[1] + (b.z - t[1]) / d * 1.4; }
  if (s.n >= 10) { s.ph = 'done'; s.msg = '10打でギブアップ。クリックで次へ'; ui(); return; }
  s.ph = 'aim'; auto();
  const l = lie(b.x, b.z), dp = dpin();
  s.msg = (s.hit ? '木に当たった! ' : '') + (l === 'green' ? 'グリーンオン! 傾斜を読んでパターで。' : l === 'bunker' ? 'バンカーに入った! SWで脱出しよう。' : '次のショット。');
  if (l === 'green') {
    if (clubs[s.club].a > 0) {
      if (dp <= 4) { popup('🔥 ニアピン!!'); fx.sfxPop('NICE ON!!', '#69f0ae', 50, 32); playCrowdCheer(false); }
      else { popup('NICE ON!!'); }
    }
    caddieSay(dp < 5 ? 'ナイスオン！バーディチャンスだよ！' : 'グリーンに乗ったね！傾斜の色と速さに注目！');
  } else if (l === 'bunker') {
    caddieSay('バンカーだ…SWで高さを出して脱出しよう！');
  }
  ui();
}

function holed() {
  s.ph = 'done';
  tone('cup');
  const py = greenY(PIN.x, PIN.z);
  fx.sfxPop3D('ｶﾗﾝ♪', '#ffd54f', PIN.x, py + 1.5, PIN.z);
  [0xffd54f, 0xff4081, 0x40e0ff, 0x69f0ae].forEach(col => fx.spawnBurst(PIN.x, py + .6, PIN.z, col, 7, 13));
  const d = s.n - PAR;
  if (d <= 0) playCrowdCheer(d <= -1);
  s.happyPose = (d <= 0); s.missPose = (d >= 2);
  const reward = s.n === 1 ? 200 : d <= -2 ? 120 : d === -1 ? 60 : d === 0 ? 30 : 10;
  coins += reward;
  if (bestScores[cur] === undefined || s.n < bestScores[cur]) {
    bestScores[cur] = s.n;
    try { localStorage.setItem('golf3d_best', JSON.stringify(bestScores)); } catch (_) {}
  }
  const lbl = s.n === 1 ? 'ホールインワン' : d <= -2 ? 'イーグル' : d === -1 ? 'バーディ' : d === 0 ? 'パー' : d === 1 ? 'ボギー' : d === 2 ? 'ダブルボギー' : '+' + d;
  popup(lbl + '! (+' + reward + 'G)');
  caddieSay(d <= -1 ? 'やったね！！最高のパッティングだったよ！' : d === 0 ? 'ナイスパー！堅実なプレーだね！' : 'お疲れさま！次のホールで取り返そう！');
  s.msg = 'カップイン! ' + s.n + '打 — ' + lbl + (roundTarget ? (cur < roundTarget - 1 ? '。クリックで次のホールへ' : '。クリックで結果表示') : '。クリックでもう一度');
  ui();
}

function showScorecard() {
  scoreSaved = false; $('saveRk').disabled = false; $('saveRk').textContent = '記録保存';
  $('pname').value = savedName;
  $('scTitle').textContent = vsRival >= 0 ? '⚔️ VSマッチ結果' : `🏆 ${roundTarget}ホール ラウンド結果`;
  $('scCol4').textContent = vsRival >= 0 ? `vs ${players[vsRival].n.slice(2)}` : 'スコア';
  const tb = $('scBody'); tb.innerHTML = ''; let totP = 0, totS = 0, totR = 0;
  for (let i = 0; i < roundTarget; i++) {
    const c = COURSES[i], st = roundScores[i] || 0, d = st - c.par; totP += c.par; totS += st;
    const tr = document.createElement('tr');
    if (vsRival >= 0) {
      const rs2 = vsScores[i] || c.par; totR += rs2;
      const w = st < rs2 ? '⭕ 勝' : st > rs2 ? '❌ 負' : '➖ 分';
      tr.innerHTML = `<td>${c.n}</td><td>${c.par}</td><td>${st}</td><td>${rs2} (${w})</td>`;
    } else {
      tr.innerHTML = `<td>${c.n}</td><td>${c.par}</td><td>${st}</td><td>${d === 0 ? 'E' : (d > 0 ? '+' + d : d)}</td>`;
    }
    tb.appendChild(tr);
  }
  const td = totS - totP, tr = document.createElement('tr'); tr.style.fontWeight = '700';
  if (vsRival >= 0) {
    const win = vsUp > 0 ? '🏆 WIN!!' : vsUp < 0 ? '😢 LOSE…' : '🤝 DRAW';
    $('scSub').textContent = `結果: ${win} (${vsUp >= 0 ? '+' + vsUp : vsUp})` + (vsUp > 0 && !roundRewarded ? '  /  勝利ボーナス +120G!' : '');
    if (vsUp > 0 && !roundRewarded) { coins += 120; roundRewarded = true; saveWallet(); }
    tr.innerHTML = `<td>合計 (${players[curP].n})</td><td>${totP}</td><td>${totS}</td><td>相手:${totR}</td>`;
  } else {
    $('scSub').textContent = `トータルスコア: ${td === 0 ? 'E' : (td > 0 ? '+' + td : td)}` + (!roundRewarded ? '  /  完走ボーナス +50G!' : '');
    if (!roundRewarded) { coins += 50; roundRewarded = true; saveWallet(); }
    tr.innerHTML = `<td>合計 (${players[curP].n})</td><td>${totP}</td><td>${totS}</td><td>${td === 0 ? 'E' : (td > 0 ? '+' + td : td)}</td>`;
  }
  tb.appendChild(tr); $('scModal').hidden = false;
}

function renderRank() {
  const tb = $('rkBody'); tb.innerHTML = '';
  if (!rankings.length) {
    tb.innerHTML = '<tr><td colspan="5" style="text-align:center;opacity:.7">まだ記録がありません（3H/18H通しで記録できます）</td></tr>';
    return;
  }
  rankings.slice(0, 10).forEach((r, i) => {
    const tr = document.createElement('tr');
    const ds = r.diff === 0 ? 'E' : (r.diff > 0 ? '+' + r.diff : r.diff);
    tr.innerHTML = `<td>${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</td><td></td><td>${r.mode}H</td><td>${r.pl}</td><td><b>${r.strokes}</b> (${ds})</td>`;
    tr.children[1].textContent = r.name;
    tb.appendChild(tr);
  });
}

function step(dt) {
  if (s.ph === 'pow') {
    s.t += dt * .85;
    s.g = 1 - Math.abs(s.t % 2 - 1);
    if (s.t >= 6) { s.ph = 'aim'; s.msg = '時間切れ。もう一度ショットを押してください'; ui(); }
  }
  if (s.ph === 'acc') {
    const accSpd = Math.min(1, Math.max(.30, (s.pw + .16) / 1.16));
    s.m += s.mdir * dt * accSpd;
    if (s.m <= -.16) { s.m = -.16; s.mdir = 1; }
    else if (s.m >= s.pw) {
      s.m = s.pw; s.mdir = -1; s.accLap++;
      if (s.accLap >= 3) { s.ph = 'aim'; s.msg = '時間切れ。もう一度ショットを押してください'; ui(); }
    }
  }
  if (s.ph !== 'fly') return;
  flyTime += dt;
  const b = s.b, v = s.v;
  if (s.treeCd > 0) s.treeCd -= dt;
  if (s.pinCd > 0) s.pinCd -= dt;
  if (s.air) {
    fly(b, v, dt, s.bounced ? { x: 0, z: 0 } : s.lat, true);
    const gyAfter = greenY(b.x, b.z);
    if (s.pinCd <= 0 && b.y < gyAfter + 8.2 && b.y >= gyAfter && dist(b.x, b.z, PIN) < .55) {
      s.pinCd = .3;
      const dx = b.x - PIN.x, dz = b.z - PIN.z, d2 = Math.hypot(dx, dz) || 1, nx = dx / d2, nz = dz / d2;
      v.x = (v.x - 2 * (v.x * nx + v.z * nz) * nx) * .45;
      v.z = (v.z - 2 * (v.x * nx + v.z * nz) * nz) * .45;
      v.y *= .4;
      fx.sfxPop3D('ｶｼｬﾝ!! ピン直撃!', '#ffd54f', PIN.x, b.y + 1, PIN.z);
      tone('pin');
    }
    const relY = b.y - gyAfter, t = treeAt(b.x, relY, b.z);
    if (t && s.treeCd <= 0) {
      const dx = b.x - t[0], dz = b.z - t[1], distT = Math.hypot(dx, dz) || 1, nx = dx / distT, nz = dz / distT;
      if (nx * v.x + nz * v.z < 0) {
        const rOut = treeR(relY) + .15;
        b.x = t[0] + nx * rOut; b.z = t[1] + nz * rOut;
        const vn = v.x * nx + v.z * nz;
        if (vn < 0) { v.x -= 1.35 * vn * nx; v.z -= 1.35 * vn * nz; }
        v.x *= .45; v.z *= .45; if (v.y > 0) v.y *= .2; s.treeCd = .18;
        fx.spawnBurst(b.x, b.y, b.z, 0x2d903b, 12, 7);
        fx.sfxPop3D('ｶﾝｯ!!', '#ffab40', b.x, b.y + 1, b.z);
        if (!s.hit) popup('ツリーヒット!');
        tone('tree'); s.hit = true;
      }
    }
    if (b.y <= gyAfter && v.y < 0) {
      b.y = gyAfter;
      const l = lie(b.x, b.z);
      if (l === 'water') {
        fx.spawnBurst(b.x, gyAfter + .2, b.z, 0x6ec6ff, 20, 11);
        fx.sfxPop3D('ﾎﾞﾁｬﾝ!!', '#4fc3f7', b.x, gyAfter + .8, b.z);
        tone('water');
        return reset('池に落ちた! 1打罰で打ち直し');
      }
      if (l === 'green' && dist(b.x, b.z, PIN) < .8 && Math.hypot(v.x, v.z) < 14) {
        b.x = PIN.x; b.z = PIN.z; return holed();
      }
      if (l === 'bunker') {
        fx.spawnBurst(b.x, gyAfter + .2, b.z, 0xe6d39a, 14, 7);
        fx.sfxPop3D('ｻﾞｸｯ!', '#ebd596', b.x, gyAfter + .8, b.z);
        tone('bunker'); v.x *= .1; v.z *= .1; v.y = 0; s.air = false;
      } else {
        let r = .5;
        if (!s.bounced) {
          s.bounced = true; r = s.ret; popup(s.lbl);
          if (v.y < -6) fx.sfxPop3D('ﾊﾞｳﾝ!', '#e0f2f1', b.x, gyAfter + .8, b.z);
        }
        v.y = -v.y * .35; v.x *= r; v.z *= r;
        if (v.y < 2.2) { v.y = 0; s.air = false; }
      }
    }
  } else {
    const l = lie(b.x, b.z), sl = slopeAt(b.x, b.z);
    if (l === 'green') { v.x += SLOPE.x * dt; v.z += SLOPE.z * dt; }
    else { v.x -= sl.gx * 4.2 * dt; v.z -= sl.gz * 4.2 * dt; }
    const rainMul = weather === 'rain' ? 1.18 : 1;
    const isAirClub = clubs[s.club].a > 0;
    const rollFric = isAirClub ? ({ green: 7.5, fair: 11.5, rough: 24, bunker: 45 }[l] || fric[l]) : fric[l];
    const sp = Math.hypot(v.x, v.z), ns = Math.max(0, sp - rollFric * rainMul / (l === 'bunker' ? 1 : balls[s.ball].r) * dt), k = sp ? ns / sp : 0;
    v.x *= k; v.z *= k; b.x += v.x * dt; b.z += v.z * dt; b.y = greenY(b.x, b.z);
    const t = treeAt(b.x, 0, b.z);
    if (t) {
      const dx = b.x - t[0], dz = b.z - t[1], d = Math.hypot(dx, dz) || 1;
      b.x = t[0] + dx / d * 1.05; b.z = t[1] + dz / d * 1.05; v.x *= -.3; v.z *= -.3; s.hit = true;
      fx.sfxPop3D('ｺﾂｯ!', '#ffab40', b.x, greenY(b.x, b.z) + .8, b.z); tone('tree');
    }
    const l2 = lie(b.x, b.z);
    if (l2 === 'water') {
      fx.spawnBurst(b.x, greenY(b.x, b.z) + .2, b.z, 0x6ec6ff, 20, 11);
      fx.sfxPop3D('ﾎﾞﾁｬﾝ!!', '#4fc3f7', b.x, greenY(b.x, b.z) + .8, b.z);
      tone('water');
      return reset('池に落ちた! 1打罰で打ち直し');
    }
    if (l2 === 'green' && dist(b.x, b.z, PIN) < .88) {
      if (ns < 7.4) { b.x = PIN.x; b.z = PIN.z; return holed(); }
      else if (s.pinCd <= 0) {
        s.pinCd = .5;
        const ang = Math.atan2(v.z, v.x) + (Math.random() > .5 ? .65 : -.65), nsp = ns * .42;
        v.x = Math.cos(ang) * nsp; v.z = Math.sin(ang) * nsp;
        fx.sfxPop3D('ｸﾙｯ… 蹴られた!', '#ff8a80', PIN.x, greenY(PIN.x, PIN.z) + 1.2, PIN.z);
        tone('lip');
      }
    }
    if (ns < .42) return land();
  }
  if (b.x < OB[0] || b.x > OB[1] || b.z > 25 || b.z < OB[2]) {
    fx.sfxPop('OB!!', '#ff5252', 50, 40);
    reset('OB! 1打罰で元の位置から打ち直し');
  }
}

function drawMinimap() {
  const W = mm.width, H = mm.height; mc.clearRect(0, 0, W, H);
  const minX = OB[0] - 6, maxX = OB[1] + 6, minZ = OB[2] - 6, maxZ = 20, sx = W / (maxX - minX), sz = H / (maxZ - minZ), sc = Math.min(sx, sz);
  const ox = (W - (maxX - minX) * sc) / 2, oz = (H - (maxZ - minZ) * sc) / 2, px = x => ox + (x - minX) * sc, pz = z => oz + (z - minZ) * sc;
  mc.fillStyle = 'rgba(198,40,40,.35)'; mc.fillRect(0, 0, W, H);
  mc.fillStyle = 'rgba(40,95,35,.85)'; mc.fillRect(px(OB[0]), pz(OB[2]), (OB[1] - OB[0]) * sc, (25 - OB[2]) * sc);
  mc.strokeStyle = '#ff5252'; mc.lineWidth = 1.2; mc.strokeRect(px(OB[0]), pz(OB[2]), (OB[1] - OB[0]) * sc, (25 - OB[2]) * sc);
  mc.fillStyle = '#5fae4c'; fwr.forEach(r => mc.fillRect(px(r[0]), pz(r[3]), (r[1] - r[0]) * sc, (r[2] - r[3]) * sc));
  mc.fillStyle = '#82d467'; mc.beginPath(); mc.arc(px(GC.x), pz(GC.z), GRR * sc, 0, 6.28); mc.fill();
  mc.fillStyle = '#3a8fd0'; ponds.forEach(p => { mc.beginPath(); mc.arc(px(p.x), pz(p.z), p.r * sc, 0, 6.28); mc.fill(); });
  mc.fillStyle = '#e6d39a'; bunk.forEach(b => { mc.beginPath(); mc.arc(px(b.x), pz(b.z), b.r * sc, 0, 6.28); mc.fill(); });
  mc.fillStyle = '#1f6b2a'; trees.forEach(t => { mc.beginPath(); mc.arc(px(t[0]), pz(t[1]), 2.5 * sc, 0, 6.28); mc.fill(); });
  mc.strokeStyle = '#ffee58'; mc.lineWidth = 1.5; mc.beginPath(); mc.moveTo(px(s.b.x), pz(s.b.z)); mc.lineTo(px(s.b.x + Math.sin(s.aim) * 50), pz(s.b.z - Math.cos(s.aim) * 50)); mc.stroke();
  mc.fillStyle = '#e53935'; mc.beginPath(); mc.arc(px(PIN.x), pz(PIN.z), 3.5, 0, 6.28); mc.fill();
  mc.fillStyle = '#fff'; mc.beginPath(); mc.arc(px(s.b.x), pz(s.b.z), 3.2, 0, 6.28); mc.fill();
}

function drawPullGuide() {
  const w = stage.clientWidth, h = stage.clientHeight;
  pullCtx.clearRect(0, 0, w, h);
  if (!s || s.ph !== 'pull' || !pull.active) return;
  const rect = cv.getBoundingClientRect(), sx = pull.sx - rect.left, sy = pull.sy - rect.top, cx = pull.cx - rect.left, cy = pull.cy - rect.top;
  const dx = cx - sx, dy = cy - sy, len = Math.hypot(dx, dy);
  pullCtx.save();
  pullCtx.beginPath(); pullCtx.arc(sx, sy, 18, 0, 6.28); pullCtx.fillStyle = 'rgba(255,255,255,.16)'; pullCtx.fill();
  pullCtx.lineWidth = 2.5; pullCtx.strokeStyle = pull.cancel ? 'rgba(255,110,110,.85)' : 'rgba(255,255,255,.78)'; pullCtx.stroke();
  if (pull.cancel) {
    if (len > 4) { pullCtx.beginPath(); pullCtx.moveTo(sx, sy); pullCtx.lineTo(cx, cy); pullCtx.strokeStyle = 'rgba(255,120,120,.55)'; pullCtx.setLineDash([5, 5]); pullCtx.stroke(); pullCtx.setLineDash([]); }
    const txt = '離すとキャンセル'; pullCtx.font = '700 13px system-ui,sans-serif'; const tw = pullCtx.measureText(txt).width + 18;
    pullCtx.fillStyle = 'rgba(20,24,28,.82)'; pullCtx.beginPath(); pullCtx.roundRect(sx - tw / 2, sy - 44, tw, 26, 13); pullCtx.fill();
    pullCtx.fillStyle = '#ff8a80'; pullCtx.textAlign = 'center'; pullCtx.textBaseline = 'middle'; pullCtx.fillText(txt, sx, sy - 31);
    pullCtx.restore(); return;
  }
  const ax = sx - dx * 1.15, ay = sy - dy * 1.15, ang = Math.atan2(ay - sy, ax - sx), p = pull.pow;
  const col = p < .45 ? '#40e0ff' : p < .8 ? '#ffd54f' : p < .96 ? '#ff8f00' : '#ff3d00';
  pullCtx.beginPath(); pullCtx.moveTo(sx, sy); pullCtx.lineTo(cx, cy); pullCtx.strokeStyle = 'rgba(255,255,255,.55)'; pullCtx.lineWidth = 3; pullCtx.setLineDash([6, 5]); pullCtx.stroke(); pullCtx.setLineDash([]);
  pullCtx.beginPath(); pullCtx.arc(cx, cy, 11, 0, 6.28); pullCtx.fillStyle = 'rgba(255,255,255,.85)'; pullCtx.fill();
  const aLen = Math.max(26, Math.hypot(ax - sx, ay - sy)), tx = sx + Math.cos(ang) * aLen, ty = sy + Math.sin(ang) * aLen;
  const pulse = p >= .96 ? 1 + .08 * Math.sin(animT * 18) : 1;
  pullCtx.save(); pullCtx.translate(sx, sy); pullCtx.rotate(ang); pullCtx.scale(pulse, pulse);
  const hw = 8 + p * 8, headL = 18 + p * 10, bodyL = Math.max(10, aLen - headL);
  const grad = pullCtx.createLinearGradient(0, 0, aLen, 0); grad.addColorStop(0, 'rgba(255,255,255,.45)'); grad.addColorStop(1, col);
  pullCtx.fillStyle = grad; pullCtx.strokeStyle = 'rgba(12,20,14,.85)'; pullCtx.lineWidth = 2.5;
  pullCtx.beginPath(); pullCtx.moveTo(0, -hw * .45); pullCtx.lineTo(bodyL, -hw * .65); pullCtx.lineTo(bodyL, -hw * 1.35); pullCtx.lineTo(bodyL + headL, 0); pullCtx.lineTo(bodyL, hw * 1.35); pullCtx.lineTo(bodyL, hw * .65); pullCtx.lineTo(0, hw * .45); pullCtx.closePath();
  pullCtx.fill(); pullCtx.stroke();
  pullCtx.restore();
  const c = clubs[s.club], isPutt = c.a === 0, l = lie(s.b.x, s.b.z);
  const mult = isPutt ? balls[s.ball].r / (weather === 'rain' ? 1.18 : 1) : players[curP].pow * (s.spOn && curP === 0 ? 1.15 : 1) * (s.pwrOn ? 1.12 : 1) * lieFactor(l);
  const est = (isPutt ? puttScale : c.R) * p * mult;
  const lbl = `${Math.round(p * 100)}% (約${est < 20 ? est.toFixed(1) : Math.round(est)}y)`;
  pullCtx.font = '800 14px system-ui,sans-serif'; const lw = pullCtx.measureText(lbl).width + 20;
  const lx = Math.max(lw / 2 + 8, Math.min(w - lw / 2 - 8, tx)), ly = Math.max(26, Math.min(h - 22, ty - 22));
  pullCtx.fillStyle = 'rgba(12,20,14,.84)'; pullCtx.beginPath(); pullCtx.roundRect(lx - lw / 2, ly - 14, lw, 28, 14); pullCtx.fill();
  pullCtx.strokeStyle = col; pullCtx.lineWidth = 1.5; pullCtx.stroke();
  pullCtx.fillStyle = '#fff'; pullCtx.textAlign = 'center'; pullCtx.textBaseline = 'middle'; pullCtx.fillText(lbl, lx, ly);
  pullCtx.restore();
}

function frame(dt) {
  animT += dt;
  const b = s.b, al = s.aim, d = { x: Math.sin(al), z: -Math.cos(al) }, right = { x: Math.cos(al), z: Math.sin(al) }, F = s.ph === 'fly';
  const onTee = b.x === 0 && b.z === 0 && !F;
  if (courseBuilder.teePeg) courseBuilder.teePeg.visible = onTee;
  if (courseBuilder.pinFlagGrp) courseBuilder.pinFlagGrp.visible = (clubs[s.club].a !== 0);

  const gy = greenY(b.x, b.z), ballY = F ? (clubs[s.club].a > 0 ? Math.max(gy, b.y) : gy) : gy;
  ball.position.set(b.x, ballY + (onTee ? .95 : .7), b.z);
  if (F) { ball.rotation.x -= Math.hypot(s.v.x, s.v.z) * dt * 1.4; ball.rotation.z += s.spin * dt * 4; }
  shadow.position.set(b.x, gy + .07, b.z);
  shadow.scale.setScalar(Math.max(.4, 1 - Math.max(0, ballY - gy) / 40));

  if (charCtrl.group) {
    if (charCtrl.rig.clubHead) {
      const ca = clubs[s.club].a;
      charCtrl.rig.clubHead.scale.set(ca === 0 ? 1.35 : s.club <= 1 ? 1.3 : .9, ca === 0 ? .65 : s.club <= 1 ? 1.15 : .85, ca === 0 ? 1.6 : s.club <= 1 ? 1.3 : .9);
    }
    charCtrl.group.position.x = (F ? s.last.x : b.x) - right.x * 1.28 - d.x * .22;
    charCtrl.group.position.z = (F ? s.last.z : b.z) - right.z * 1.28 - d.z * .22;
    charCtrl.group.rotation.y = -al;
    charCtrl.animate(dt, animT, s, swingState, clubs, greenY);
  }

  clouds.children.forEach((c, idx) => {
    c.position.x += dt * (.8 + (idx % 3) * .3);
    if (c.position.x > 360) c.position.x = -360;
  });

  if (weather === 'rain' && rainMesh.visible) {
    rainMesh.position.set(cam.position.x, 0, cam.position.z);
    const rp = rainGeo.attributes.position.array;
    for (let i = 0; i < RAIN_N; i++) {
      rp[i * 6 + 1] -= 34 * dt; rp[i * 6 + 4] -= 34 * dt;
      if (rp[i * 6 + 1] < 0) { const ny = 50 + Math.random() * 10; rp[i * 6 + 1] = ny; rp[i * 6 + 4] = ny - 2.2; }
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  if (F && ballY > gy + .5) {
    trailTick += dt;
    if (trailTick > .022) {
      trailTick = 0;
      fx.pushTrailPoint(b.x, ballY + .7, b.z, s.justTrail, animT);
    }
  }
  fx.update(dt);

  let tp, tl;
  if (flyover.active) {
    flyover.t += dt;
    const u = Math.min(1, flyover.t / flyover.dur);
    const smU = u * u * (3 - 2 * u);
    const startP = new THREE.Vector3(GC.x + 14, greenY(GC.x, GC.z) + 28, GC.z - 22);
    const endP = new THREE.Vector3(-d.x * 14, greenY(0, 0) + 6, -d.z * 14);
    tp = new THREE.Vector3().lerpVectors(startP, endP, smU);
    tp.x += Math.sin(smU * Math.PI) * 18;
    const startL = new THREE.Vector3(PIN.x, greenY(PIN.x, PIN.z) + 1, PIN.z);
    const endL = new THREE.Vector3(d.x * 28, 2, d.z * 28);
    tl = new THREE.Vector3().lerpVectors(startL, endL, smU);
    if (u >= 1) skipFlyover();
  } else if (topView && !F) {
    clampOv();
    tp = new THREE.Vector3(ovCam.x, ovCam.zoom, ovCam.z + ovCam.zoom * .32);
    tl = new THREE.Vector3(ovCam.x, 0, ovCam.z);
  } else if (spotView && !F) {
    const sx = landSpot.x, sz = landSpot.z, sy = landSpot.y;
    tp = new THREE.Vector3(sx - d.x * 22 + right.x * 8, sy + 14, sz - d.z * 22 + right.z * 8);
    tl = new THREE.Vector3(sx, sy + .5, sz);
  } else if (F && dpin() < 22 && (ballY - gy) < 6) {
    const pdx = PIN.x - b.x, pdz = PIN.z - b.z, pd = Math.hypot(pdx, pdz) || 1, px = pdx / pd, pz = pdz / pd;
    tp = new THREE.Vector3(PIN.x + px * 8 - pz * 5.5, greenY(PIN.x, PIN.z) + 4.5, PIN.z + pz * 8 + px * 5.5);
    tl = new THREE.Vector3((b.x + PIN.x) * .5, greenY(PIN.x, PIN.z) + .6, (b.z + PIN.z) * .5);
  } else if (F && clubs[s.club].a > 0) {
    const h = Math.hypot(s.v.x, s.v.z); if (h > 2) s.cdir = { x: s.v.x / h, z: s.v.z / h };
    const dx = s.cdir.x, dz = s.cdir.z, rx = dz, rz = -dx, relH = Math.max(0, ballY - gy), lastY = greenY(s.last.x, s.last.z);
    if (flyTime < .85) {
      tp = new THREE.Vector3(s.last.x - dx * 10 + rx * 4, lastY + 3.4, s.last.z - dz * 10 + rz * 4);
      tl = new THREE.Vector3(b.x, gy + relH * .85 + 1, b.z);
    } else if (s.v.y > 0 || relH > 9) {
      tp = new THREE.Vector3(b.x - dx * 15 + rx * 9, gy + relH * .65 + 6.5, b.z - dz * 15 + rz * 9);
      tl = new THREE.Vector3(b.x + dx * 18, gy + relH * .5, b.z + dz * 18);
    } else {
      tp = new THREE.Vector3(b.x - dx * 16, gy + relH * .6 + 9.5, b.z - dz * 16);
      tl = new THREE.Vector3(b.x + dx * 24, gy + 1, b.z + dz * 24);
    }
  } else {
    let dx = d.x, dz = d.z;
    if (F) { const h = Math.hypot(s.v.x, s.v.z); if (h > 2) s.cdir = { x: s.v.x / h, z: s.v.z / h }; dx = s.cdir.x; dz = s.cdir.z; }
    const closePut = (!F && clubs[s.club].a === 0), relH = Math.max(0, ballY - gy);
    tp = new THREE.Vector3(b.x - dx * (F ? 16 : closePut ? 9 : 14), gy + relH * .5 + (F ? 7 : closePut ? 4.2 : 6), b.z - dz * (F ? 16 : closePut ? 9 : 14));
    tl = new THREE.Vector3(b.x + dx * (closePut ? 14 : 28), gy + Math.max(relH * .6, closePut ? .8 : 2), b.z + dz * (closePut ? 14 : 28));
  }

  if (Math.abs(camFov - 55) > .05) {
    camFov += (55 - camFov) * Math.min(1, dt * 4.5);
    cam.fov = camFov;
    cam.updateProjectionMatrix();
  }
  const k = flyover.active ? 1 - Math.exp(-dt * 12) : 1 - Math.exp(-dt * (topView ? 10 : F ? 4.5 : 3.8));
  cam.position.lerp(tp, k);
  if (camShake > 0) {
    camShake = Math.max(0, camShake - dt * 1.6);
    cam.position.x += (Math.random() - .5) * camShake;
    cam.position.y += (Math.random() - .5) * camShake;
  }
  look.lerp(tl, k);
  cam.lookAt(look);
  cam.updateMatrixWorld();

  courseBuilder.update(animT, wm, cam.position, b, topView, spotView);

  const aimed = s.ph === 'aim' || s.ph === 'pow' || s.ph === 'acc' || s.ph === 'pull';
  line.visible = aimed;
  if (!aimed) { hm.visible = false; landRing.visible = false; puttLine.visible = false; }
  if (s.ph === 'aim' || s.ph === 'pull') ghost();
  if (landRing.visible) { const sc = 1 + .12 * Math.sin(animT * 5); landRing.scale.set(sc, sc, 1); }

  const cr = wx * Math.cos(al) + wz * Math.sin(al), ar = wx * d.x + wz * d.z;
  $('wa').style.transform = 'rotate(' + Math.atan2(cr, ar) / R2 + 'deg)';
  $('wbox').classList.toggle('dim', clubs[s.club].a === 0);

  const curLie = lie(b.x, b.z);
  const dh = Math.round((greenY(PIN.x, PIN.z) - gy) * 1.09);
  $('ev').textContent = (dh > 0 ? '+' : '') + dh;
  $('cn').textContent = (roundTarget && vsRival < 0 ? `${roundTarget}H ` : '') + `H${cur + 1} P${PAR} • ${s.n}打`;
  $('ds').textContent = Math.round(dpin());
  $('lie').textContent = LN[curLie];
  const hideMsg = !s.msg || s.msg === '次のショット。' || s.msg.startsWith('ティーショット。');
  $('msgBox').hidden = hideMsg;
  $('msg').textContent = s.msg;

  const slLie = getSlopeLie();
  if (curLie !== 'green' && (Math.abs(slLie.ud) > .04 || Math.abs(slLie.sd) > .04)) {
    const uS = slLie.ud > .04 ? '左足上' : slLie.ud < -.04 ? '左足下' : '';
    const sS = slLie.sd > .04 ? 'つま先下(右飛)' : slLie.sd < -.04 ? 'つま先上(左飛)' : '';
    $('lieSlope').textContent = '傾斜 ' + [uS, sS].filter(Boolean).join('・');
    $('lieSlope').hidden = false;
  } else {
    $('lieSlope').hidden = true;
  }

  if (curLie === 'green' || clubs[s.club].a === 0) {
    const sd = SLOPE.x * right.x + SLOPE.z * right.z, ud = SLOPE.x * d.x + SLOPE.z * d.z;
    const sTxt = Math.abs(sd) < .12 ? '真っ直ぐ' : (sd > 0 ? '右へ切れる' : '左へ切れる') + (Math.abs(sd) > .5 ? '(強)' : '');
    const uTxt = Math.abs(ud) < .15 ? '' : (ud > 0 ? '・下り' : '・上り');
    $('slp').textContent = 'グリーン ' + sTxt + uTxt;
    $('slp').hidden = false;
  } else {
    $('slp').hidden = true;
  }

  const cc = clubs[s.club], cLbl = cc.a === 0 ? `パット(${puttScale}y)` : `${cc.n}(${cc.R}y)`;
  $('go').textContent = topView ? '🔭 俯瞰中（見るだけ）' : s.ph === 'flyover' ? '🎬 スキップ' : s.ph === 'done' ? (roundTarget && cur < roundTarget - 1 ? '次のホールへ ▶' : 'もう一度遊ぶ') : s.ph === 'pull' ? '離してショット!' : s.ph === 'aim' ? (swingMode === 'pull' ? `引っ張る • ${cLbl}` : `⛳ ショット • ${cLbl}`) : s.ph === 'pow' ? 'パワー決定！' : s.ph === 'acc' ? 'ジャスト！' : '飛行中…';

  const on = s.ph === 'pow' || s.ph === 'acc', isPutt = clubs[s.club].a === 0;
  $('gauge').hidden = !on;
  $('gauge').classList.toggle('acc-on', s.ph === 'acc');
  $('gauge').classList.toggle('putt-on', isPutt);
  if (on) {
    const p = s.ph === 'pow', v = p ? s.g : s.pw;
    $('giTxt').textContent = isPutt ? `⛳ パット距離 (最大${puttScale}y)` : (p ? (s.spOn && curP === 2 ? '② 押してショット! (⚡自動ジャスト)' : '② パワー決定! (↑↓打点変更可)') : '③ 緑のゾーンでジャスト!');
    $('giSpin').textContent = isPutt ? '' : '打点: ' + vSpins[s.vSpin].n;
    $('fill').style.width = v * 100 + '%';
    $('mk').style.display = p ? 'none' : 'block';
    $('mk').style.left = s.m * 100 + '%';
    const spinR = vSpins[s.vSpin].id === 'back' ? .98 : vSpins[s.vSpin].id === 'top' ? 1.14 : 1.08;
    const mult = isPutt ? balls[s.ball].r / (weather === 'rain' ? 1.18 : 1) : players[curP].pow * (s.spOn && curP === 0 ? 1.15 : 1) * (s.pwrOn ? 1.12 : 1) * lieFactor(lie(b.x, b.z)) * balls[s.ball].d * spinR;
    const maxR = isPutt ? puttScale : clubs[s.club].R;
    const pinR = Math.min(1, dpin() / (maxR * mult));
    $('pinMk').style.left = (pinR * 100) + '%';
    const est = maxR * v * mult;
    $('gp').textContent = (isPutt ? 'タッチ ' : '飛距離 ') + (est < 20 ? est.toFixed(1) : Math.round(est)) + 'y(目安)  |  ⚑ピン到達目安';
  }

  const ov = $('ovLabels');
  if ((topView || spotView) && !F) {
    const pts = [{ x: PIN.x, y: greenY(PIN.x, PIN.z) + .5, z: PIN.z, cls: 'cup', txt: '⛳ ' + Math.round(dpin()) + 'y' }];
    bunk.forEach(bk => pts.push({ x: bk.x, y: greenY(bk.x, bk.z) + .2, z: bk.z, cls: 'bunk', txt: '砂 ' + Math.round(dist(b.x, b.z, bk)) + 'y' }));
    ponds.forEach(pn => pts.push({ x: pn.x, y: greenY(pn.x, pn.z) + .2, z: pn.z, cls: 'pond', txt: '池 ' + Math.round(dist(b.x, b.z, pn)) + 'y' }));
    while (ov.children.length < pts.length) { const el = document.createElement('div'); ov.appendChild(el); }
    while (ov.children.length > pts.length) { ov.lastChild.remove(); }
    pts.forEach((pt, idx) => {
      const el = ov.children[idx], v = new THREE.Vector3(pt.x, pt.y, pt.z).project(cam);
      if (v.z > 1) { el.hidden = true; return; }
      el.hidden = false; el.className = 'ovlbl ' + pt.cls; el.textContent = pt.txt;
      el.style.left = Math.max(7, Math.min(93, (v.x * .5 + .5) * 100)) + '%';
      el.style.top = Math.max(12, Math.min(88, (-v.y * .5 + .5) * 100)) + '%';
    });
    ov.hidden = false;
  } else {
    ov.hidden = true;
  }

  drawMinimap();
  drawPullGuide();
}

let t0 = 0;
function loop(t) {
  const dt = Math.min((t - t0) / 1000 || 0, .05);
  t0 = t;
  for (let i = 0; i < 4; i++) step(dt / 4);
  frame(dt);
  if (highQuality) composer.render();
  else ren.render(scene, cam);
  requestAnimationFrame(loop);
}

/* ---- Input & Modals ---- */
function setTopView(on) {
  if (on === topView) return;
  if (flyover.active) skipFlyover();
  if (on) { cancelSwing(); spotView = false; fitOv(); }
  topView = on;
  $('vbtn').classList.toggle('on', topView);
  $('vbtn').textContent = topView ? '↩️ 戻る' : '🔭 俯瞰';
  $('spotBtn').classList.remove('on');
  $('ovBar').hidden = !topView;
  cv.classList.toggle('ov-grab', topView);
  ui();
}
function adj(f) { if (!topView && s.ph === 'aim') s.aim += f; }
function hold(id, f) {
  const e = $(id); let iv;
  const stop = () => { clearInterval(iv); iv = null; };
  e.onpointerdown = ev => {
    if (topView) return;
    adj(f); clearInterval(iv); iv = setInterval(() => adj(f), 60);
    try { e.setPointerCapture(ev.pointerId); } catch (_) {}
  };
  e.onpointerup = e.onpointercancel = stop;
}
hold('al', -1.2 * R2);
hold('ar', 1.2 * R2);

$('sp').oninput = e => { if (!topView && s.ph === 'aim') { s.spin = +e.target.value; $('spv').textContent = s.spin; } else e.target.value = s.spin; };
$('vbtn').onclick = () => { setTopView(!topView); $('vbtn').blur(); };
$('ovExit').onclick = () => { setTopView(false); $('ovExit').blur(); };
$('ovZin').onclick = () => { ovCam.zoom *= 0.78; clampOv(); $('ovZin').blur(); };
$('ovZout').onclick = () => { ovCam.zoom *= 1.28; clampOv(); $('ovZout').blur(); };
$('ovFit').onclick = () => { fitOv(); $('ovFit').blur(); };
$('spotBtn').onclick = () => { if (flyover.active) skipFlyover(); if (topView) setTopView(false); cancelSwing(); spotView = !spotView; $('spotBtn').classList.toggle('on', spotView); $('spotBtn').blur(); };
$('sbtn').onclick = () => { setMuted(!isMuted()); $('sbtn').textContent = isMuted() ? '🔇 消音' : '🔊 音'; $('sbtn').blur(); };
$('cbtn').onclick = () => { const h = $('cfgPanel').hidden; $('cfgPanel').hidden = !h; $('cbtn').classList.toggle('on', h); $('cbtn').blur(); };

document.querySelectorAll('#swingModeCfg button').forEach(b => { b.onclick = () => { setSwingMode(b.dataset.mode); b.blur(); }; });
document.querySelectorAll('#gfxCfg button').forEach(b => { b.onclick = () => { highQuality = b.dataset.q === 'high'; ui(); b.blur(); }; });
document.querySelectorAll('#weatherCfg button').forEach(b => { b.onclick = () => { setWeather(b.dataset.w); b.blur(); }; });

$('r3btn').onclick = () => startRound(3);
$('r18btn').onclick = () => startRound(18);
$('vs3btn').onclick = () => startRound(3, true);
$('r1btn').onclick = () => { roundTarget = 0; vsRival = -1; powerStock = 2; roundScores = []; ui(); $('cfgPanel').hidden = true; $('cbtn').classList.remove('on'); };
$('spbtn').onclick = () => { if (s.ph === 'aim' && !s.spUsed) { s.spOn = !s.spOn; ui(); } $('spbtn').blur(); };
$('pwbtn').onclick = () => { if (s.ph === 'aim' && powerStock > 0 && clubs[s.club].a > 0) { s.pwrOn = !s.pwrOn; ui(); } $('pwbtn').blur(); };

function renderShop() {
  $('shopCoin').textContent = '所持: 🪙 ' + coins + 'G';
  const list = $('shopList'); list.innerHTML = '';
  const items = [...gearSets.filter(g => g.cost > 0).map(g => ({ ...g, type: 'gear' })), ...balls.filter(b => b.cost > 0).map(b => ({ ...b, type: 'ball' }))];
  items.forEach(it => {
    const owned = unlocked.includes(it.id);
    const row = document.createElement('div'); row.className = 'shopitem';
    row.innerHTML = `<div><b>${it.type === 'gear' ? '🏌️ ' + it.n + 'クラブ' : '⚪ ' + it.n + 'ボール'}</b><div style="font-size:.75rem;opacity:.8">${it.desc}</div></div>`;
    const btn = document.createElement('button');
    if (owned) { btn.textContent = '購入済み ✓'; btn.disabled = true; }
    else {
      btn.textContent = `🪙 ${it.cost}G で購入`; btn.className = 'go'; btn.disabled = coins < it.cost;
      btn.onclick = () => { if (coins >= it.cost) { coins -= it.cost; unlocked.push(it.id); saveWallet(); renderShop(); ui(); } };
    }
    row.appendChild(btn); list.appendChild(row);
  });
}
$('shopBtn').onclick = () => { renderShop(); $('shopModal').hidden = false; $('shopBtn').blur(); };
$('shopClose').onclick = () => { $('shopModal').hidden = true; };

$('saveRk').onclick = () => {
  if (scoreSaved) return;
  const nm = ($('pname').value || 'あなた').trim().slice(0, 12); savedName = nm;
  let totP = 0, totS = 0; for (let i = 0; i < roundTarget; i++) { totP += COURSES[i].par; totS += (roundScores[i] || 0); }
  rankings.push({ name: nm, mode: vsRival >= 0 ? 'VS' + roundTarget : roundTarget, pl: players[curP].n, strokes: totS, diff: totS - totP, date: new Date().toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' }) });
  rankings.sort((a, b) => a.diff - b.diff || a.strokes - b.strokes); rankings = rankings.slice(0, 20);
  try { localStorage.setItem('golf3d_rank_v1', JSON.stringify(rankings)); localStorage.setItem('golf3d_name', nm); } catch (_) {}
  scoreSaved = true; $('saveRk').disabled = true; $('saveRk').textContent = '保存済み✓';
};
$('scRankBtn').onclick = () => { $('scModal').hidden = true; renderRank(); $('rkModal').hidden = false; };
$('scClose').onclick = () => { $('scModal').hidden = true; startRound(roundTarget || 3, vsRival >= 0); };
$('scHome').onclick = () => { $('scModal').hidden = true; openHome(); };
$('rkbtn').onclick = () => { renderRank(); $('rkModal').hidden = false; $('rkbtn').blur(); };

function renderSetup() {
  const ssw = $('setupSwing');
  if (ssw) {
    ssw.innerHTML = '';
    [['gauge', '🎯 3回押しゲージ'], ['pull', '🏹 ひっぱりショット']].forEach(([m, lbl]) => {
      const b = document.createElement('button'); b.textContent = lbl; if (swingMode === m) b.className = 'on';
      b.onclick = () => setSwingMode(m); ssw.appendChild(b);
    });
  }
  const sm = $('setupMode'); sm.innerHTML = '';
  [[0, '単ホール練習'], [3, '🏆 3H通し'], [18, '🏆 18H通し'], ['vs3', '⚔️ VSマッチ(3H)']].forEach(([m, lbl]) => {
    const b = document.createElement('button'); b.textContent = lbl; if (setupMode === m) b.className = 'on';
    b.onclick = () => { setupMode = m; renderSetup(); }; sm.appendChild(b);
  });
  const sh = $('setupHoleSel');
  if (!sh.options.length) { COURSES.forEach((c, i) => { const o = document.createElement('option'); o.value = i; o.textContent = c.n; sh.appendChild(o); }); }
  sh.value = setupHole; $('setupHoleRow').hidden = (setupMode !== 0);
  const sp = $('setupPl'); sp.innerHTML = '';
  players.forEach((p, i) => {
    const b = document.createElement('button'); b.className = 'pickcard' + (curP === i ? ' on' : '');
    b.innerHTML = `<b><span>${p.n}</span><span style="font-size:.75rem;color:var(--acc)">⚡ ${p.spName}</span></b><small>${p.skill}</small><div class="statbars"><div>飛距離<div class="sbar"><i style="width:${p.bars[0]}%"></i></div></div><div>正確性<div class="sbar"><i style="width:${p.bars[1]}%"></i></div></div><div>スピン<div class="sbar"><i style="width:${p.bars[2]}%"></i></div></div></div>`;
    b.onclick = () => { curP = i; charCtrl.build(i); renderSetup(); ui(); }; sp.appendChild(b);
  });
  const sb = $('setupBl'); sb.innerHTML = '';
  balls.forEach((bl, i) => {
    const owned = unlocked.includes(bl.id);
    const b = document.createElement('button'); b.className = 'pickcard' + (curB === i ? ' on' : ''); b.disabled = !owned;
    b.innerHTML = `<b><span>${bl.n}ボール</span><span>${owned ? '' : '🔒 ' + bl.cost + 'G'}</span></b><small>${bl.desc}</small>`;
    b.onclick = () => { if (!owned) return; curB = i; if (s) s.ball = i; renderSetup(); ui(); }; sb.appendChild(b);
  });
  const sg = $('setupGear'); sg.innerHTML = '';
  gearSets.forEach((g, i) => {
    const owned = unlocked.includes(g.id);
    const b = document.createElement('button'); b.textContent = g.n + (owned ? '' : ' 🔒'); if (curG === i) b.className = 'on'; b.disabled = !owned;
    b.onclick = () => { if (!owned) return; applyGear(i); renderSetup(); ui(); }; sg.appendChild(b);
  });
}
$('setupHoleSel').onchange = e => { setupHole = +e.target.value; };
function openHome() {
  setupMode = vsRival >= 0 ? 'vs3' : roundTarget;
  setupHole = cur;
  renderSetup();
  $('setupClose').hidden = (s && s.n === 0 && (s.ph === 'aim' || s.ph === 'flyover') && !roundTarget && cur === 0);
  $('setupModal').hidden = false;
}
$('homeBtn').onclick = () => { openHome(); $('homeBtn').blur(); };
$('setupClose').onclick = () => { $('setupModal').hidden = true; };
$('startPlayBtn').onclick = () => {
  $('setupModal').hidden = true;
  if (setupMode === 0) { roundTarget = 0; vsRival = -1; powerStock = 2; roundScores = []; build(setupHole); init(); }
  else if (setupMode === 'vs3') { startRound(3, true); }
  else { startRound(setupMode, false); }
};
$('rkClose').onclick = () => { $('rkModal').hidden = true; };
$('rkClear').onclick = () => { rankings = []; try { localStorage.removeItem('golf3d_rank_v1'); } catch (_) {} renderRank(); };

let dragX = null, dragMoved = false, ovPtrs = new Map(), ovPinch = 0, ovDrag = { x: 0, y: 0, active: false };
cv.addEventListener('pointerdown', e => {
  if (!isMuted()) try { ensureAudio(); } catch (_) {}
  if (flyover.active) { skipFlyover(); return; }
  if (topView) {
    ovPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ovPtrs.size === 1) ovDrag = { x: e.clientX, y: e.clientY, active: true };
    else if (ovPtrs.size === 2) { const pts = [...ovPtrs.values()]; ovPinch = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y); ovDrag.active = false; }
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    return;
  }
  if (s.ph === 'pow' || s.ph === 'acc' || s.ph === 'done') { press(); return; }
  if (s.ph === 'aim') {
    if (swingMode === 'pull') {
      pull = { active: true, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, baseAim: s.aim, pow: 0, cancel: true };
      s.ph = 'pull'; s.pw = 0;
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      return;
    }
    dragX = e.clientX; dragMoved = false; try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  }
});

cv.addEventListener('pointermove', e => {
  if (topView) {
    if (ovPtrs.has(e.pointerId)) ovPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ovPtrs.size === 2) {
      const pts = [...ovPtrs.values()], d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (ovPinch > 0 && d > 0) { ovCam.zoom *= ovPinch / d; clampOv(); }
      ovPinch = d; return;
    }
    if (ovDrag.active) {
      const dx = e.clientX - ovDrag.x, dy = e.clientY - ovDrag.y;
      ovCam.x -= dx * ovCam.zoom * .0024; ovCam.z -= dy * ovCam.zoom * .0024; clampOv();
      ovDrag.x = e.clientX; ovDrag.y = e.clientY;
    }
    return;
  }
  if (swingMode === 'pull' && pull.active && s.ph === 'pull') {
    pull.cx = e.clientX; pull.cy = e.clientY;
    const dx = pull.cx - pull.sx, dy = pull.cy - pull.sy, distP = Math.hypot(dx, Math.max(0, dy));
    const maxPull = Math.max(90, Math.min(190, stage.clientHeight * .42));
    if (dy < -12 || Math.hypot(dx, dy) < 14) { pull.cancel = true; pull.pow = 0; s.pw = 0; s.aim = pull.baseAim; return; }
    pull.cancel = false;
    pull.pow = Math.max(.05, Math.min(1, distP / maxPull)); s.pw = pull.pow;
    const aimOff = Math.max(-.68, Math.min(.68, -Math.atan2(dx, Math.max(40, dy)) * .68));
    s.aim = pull.baseAim + aimOff;
    return;
  }
  if (dragX === null || s.ph !== 'aim') return;
  const dx = e.clientX - dragX; if (Math.abs(dx) > 4) dragMoved = true;
  if (dragMoved) { s.aim += dx * (clubs[s.club].a === 0 ? .0022 : .0045); dragX = e.clientX; }
});

cv.addEventListener('pointerup', e => {
  ovPtrs.delete(e.pointerId); if (ovPtrs.size < 2) ovPinch = 0; if (ovPtrs.size === 0) ovDrag.active = false;
  if (topView) return;
  if (swingMode === 'pull' && pull.active) {
    pull.active = false;
    if (s.ph === 'pull') {
      if (pull.cancel || pull.pow < .05) { s.ph = 'aim'; s.aim = pull.baseAim; s.pw = 0; s.msg = 'ショットをキャンセルしました'; ui(); }
      else { firePull(pull.pow); }
    }
    return;
  }
  if (dragX !== null) { if (!dragMoved && s.ph === 'aim') press(); dragX = null; dragMoved = false; }
});

cv.addEventListener('pointercancel', e => {
  ovPtrs.delete(e.pointerId); ovPinch = 0; ovDrag.active = false;
  if (pull.active) { pull.active = false; if (s.ph === 'pull') { s.ph = 'aim'; s.aim = pull.baseAim; s.pw = 0; ui(); } }
  dragX = null; dragMoved = false;
});

cv.addEventListener('wheel', e => { if (!topView) return; e.preventDefault(); ovCam.zoom *= (1 + Math.sign(e.deltaY) * .14); clampOv(); }, { passive: false });
$('go').onclick = () => { press(); $('go').blur(); };

addEventListener('keydown', e => {
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  if (e.key === 'Escape') {
    if (!$('setupModal').hidden) { $('setupModal').hidden = true; return; }
    if (!$('shopModal').hidden) { $('shopModal').hidden = true; return; }
    if (!$('rkModal').hidden) { $('rkModal').hidden = true; return; }
    if (!$('cfgPanel').hidden) { $('cfgPanel').hidden = true; $('cbtn').classList.remove('on'); return; }
    if (topView) { setTopView(false); return; }
  }
  if (e.key === 'm' || e.key === 'M') { $('vbtn').click(); return; }
  if (topView) {
    const pan = ovCam.zoom * .1;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); ovCam.x -= pan; clampOv(); }
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); ovCam.x += pan; clampOv(); }
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); ovCam.z -= pan; clampOv(); }
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); ovCam.z += pan; clampOv(); }
    if (e.key === '+' || e.key === '=') { ovCam.zoom *= .82; clampOv(); }
    if (e.key === '-') { ovCam.zoom *= 1.22; clampOv(); }
    return;
  }
  if (e.code === 'Space') { e.preventDefault(); press(); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); adj(-1.2 * R2); }
  if (e.key === 'ArrowRight') { e.preventDefault(); adj(1.2 * R2); }
  if ((e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') && (s.ph === 'aim' || s.ph === 'pow' || s.ph === 'acc')) { e.preventDefault(); s.vSpin = 0; ui(); }
  if ((e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') && (s.ph === 'aim' || s.ph === 'pow' || s.ph === 'acc')) { e.preventDefault(); s.vSpin = s.vSpin === 2 ? 1 : 2; ui(); }
  if ((e.key === 'q' || e.key === 'e') && s.ph === 'aim') { s.spin = Math.max(-3, Math.min(3, s.spin + (e.key === 'e' ? 1 : -1))); $('sp').value = s.spin; $('spv').textContent = s.spin; }
  if (e.key === 'c' || e.key === 'C') { $('spotBtn').click(); }
  if (e.key === 'p' || e.key === 'P') { $('pwbtn').click(); }
  const n = +e.key;
  if (n >= 1 && n <= clubs.length && s.ph === 'aim') {
    s.club = n - 1;
    const h = clubHint(); if (h) s.msg = h;
    if (clubs[s.club].a === 0) puttScale = dpin() < 8 ? 15 : dpin() < 18 ? 25 : 40;
    ui();
  }
});

function startApp() {
  try {
    applyGear(0);
    build(0);
    charCtrl.build(0);
    setWeather('sun');
    init(true);
    cam.position.set(0, 6, 14);
    look.set(0, 2, -28);
    openHome();
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    const mb = $('msgBox'), ms = $('msg');
    if (mb && ms) { mb.hidden = false; ms.textContent = '起動エラー: ' + (err?.message || err); }
  }
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', startApp);
else startApp();
