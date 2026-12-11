import * as THREE from 'three';

let _gradMap = null;
export function getToonGradient() {
  if (_gradMap) return _gradMap;
  const data = new Uint8Array([
    82, 82, 82, 255,
    148, 148, 148, 255,
    218, 218, 218, 255,
    255, 255, 255, 255
  ]);
  _gradMap = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  _gradMap.minFilter = THREE.NearestFilter;
  _gradMap.magFilter = THREE.NearestFilter;
  _gradMap.generateMipmaps = false;
  _gradMap.needsUpdate = true;
  return _gradMap;
}

export function toonMat(color, extra = {}) {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: getToonGradient(),
    ...extra
  });
}

const outlineMatCache = new Map();
export function addOutline(mesh, scale = 1.06, color = 0x162218) {
  let mat = outlineMatCache.get(color);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    outlineMatCache.set(color, mat);
  }
  const ol = new THREE.Mesh(mesh.geometry, mat);
  ol.scale.setScalar(scale);
  ol.castShadow = false;
  ol.receiveShadow = false;
  mesh.add(ol);
  return ol;
}

export function mkTex(w, h, fn, rx = 1, ry = 1) {
  const cv2 = document.createElement('canvas');
  cv2.width = w;
  cv2.height = h;
  fn(cv2.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv2);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createSkyShaderMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x1b66c9) },
      uMidColor: { value: new THREE.Color(0x6ec3f7) },
      uBotColor: { value: new THREE.Color(0xdff5ea) },
      uSunDir: { value: new THREE.Vector3(-0.35, 0.42, -0.75).normalize() },
      uSunColor: { value: new THREE.Color(0xfff5c0) },
      uSunGlow: { value: 1.0 }
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uBotColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunGlow;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, -0.1, 1.0);
        vec3 col = mix(uBotColor, uMidColor, smoothstep(-0.02, 0.22, h));
        col = mix(col, uTopColor, smoothstep(0.18, 0.78, h));
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 24.0) * 0.42 * uSunGlow;
        col += uSunColor * smoothstep(0.9965, 0.9992, sunAmt) * 1.15 * uSunGlow;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

export function createWaterShaderMaterial(radius = 20) {
  return new THREE.ShaderMaterial({
    transparent: false,
    uniforms: {
      uTime: { value: 0 },
      uRadius: { value: radius },
      uDeepColor: { value: new THREE.Color(0x1368ad) },
      uShallowColor: { value: new THREE.Color(0x3ec6e8) },
      uFoamColor: { value: new THREE.Color(0xeefbff) },
      uSunDir: { value: new THREE.Vector3(-0.4, 0.65, 0.3).normalize() }
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vLocal;
      varying float vWave;
      void main() {
        vLocal = position.xy;
        float w = sin(position.x * 0.35 + uTime * 2.2) * cos(position.y * 0.32 - uTime * 1.8) * 0.06;
        vWave = w;
        vec3 pos = position + vec3(0.0, 0.0, w);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uRadius;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      varying vec2 vLocal;
      varying float vWave;
      void main() {
        float r = length(vLocal) / max(uRadius, 1.0);
        vec3 col = mix(uDeepColor, uShallowColor, smoothstep(0.25, 0.98, r));
        float ripple = sin(length(vLocal) * 1.6 - uTime * 2.8 + vWave * 12.0);
        float glint = smoothstep(0.76, 0.98, sin(vLocal.x * 0.9 + uTime * 1.6) * cos(vLocal.y * 0.85 - uTime * 1.3));
        col += vec3(0.35, 0.48, 0.55) * glint * 0.45;
        float foam = smoothstep(0.86, 0.98, r + ripple * 0.045);
        col = mix(col, uFoamColor, foam * 0.72);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}
