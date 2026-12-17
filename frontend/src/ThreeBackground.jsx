import React, {
  Component,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BLOSSOM_COLOURS = ['#e79038', '#f0b64f', '#dc7a35', '#cf6142', '#f3d182', '#e8a34c'];
const LEAF_COLOURS = ['#5d7c62', '#77927a', '#496a52', '#69866b'];

const BACKDROP_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BACKDROP_FRAGMENT = `
  varying vec2 vUv;
  uniform float uTime;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.58;
    for (int i = 0; i < 3; i++) {
      value += amplitude * noise(p);
      p = p * 2.03 + vec2(17.3, 9.1);
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec2 uv = vUv;
    float t = uTime * 0.032;
    vec2 p = uv * vec2(2.7, 1.9);

    float n1 = fbm(p + vec2(t, sin(t * 0.7) * 0.25));
    float n2 = fbm(p * 1.25 + vec2(-t * 0.55, n1 * 0.6 + t * 0.35) + 4.7);
    float n3 = fbm(p * 0.9 + vec2(8.2, t * 0.4));

    vec3 ivory = vec3(0.976, 0.949, 0.902);
    vec3 sand = vec3(0.945, 0.886, 0.800);
    vec3 blush = vec3(0.929, 0.804, 0.682);
    vec3 sage = vec3(0.835, 0.863, 0.812);
    vec3 gold = vec3(0.945, 0.835, 0.604);

    vec3 col = mix(ivory, sand, smoothstep(0.18, 0.88, n1));

    float warm = smoothstep(0.38, 0.84, n2) * (0.62 + 0.38 * smoothstep(0.1, 0.95, uv.y));
    col = mix(col, blush, warm * 0.6);

    float sageMask = smoothstep(0.5, 0.86, n3) * (0.9 - smoothstep(0.15, 0.85, uv.y)) * 0.5;
    col = mix(col, sage, sageMask);

    float glow = smoothstep(0.42, 0.82, n1 * 0.55 + n2 * 0.6);
    col = mix(col, gold, glow * 0.34);

    float lightPool = exp(-3.2 * distance(uv, vec2(0.72, 0.84)));
    col += vec3(0.05, 0.04, 0.02) * lightPool;

    float shade = smoothstep(0.05, 1.0, distance(uv, vec2(0.46, 0.42)));
    col *= 0.975 - shade * 0.035;

    float grain = hash(gl_FragCoord.xy + floor(uTime * 24.0)) - 0.5;
    col += grain * 0.016;

    gl_FragColor = vec4(col, 1.0);
  }
`;

function mulberry32(seed) {
  let value = seed;
  return () => {
    value |= 0;
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ));

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  return reduced;
}

function webglAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function useDispose(resources) {
  useEffect(() => () => {
    for (const resource of resources) resource?.dispose?.();
  }, [resources]);
}

function getParallax(pointer, reduced) {
  const scroll = reduced ? 0 : Math.min(window.scrollY / Math.max(window.innerHeight, 1), 1.6);
  return {
    px: reduced ? 0 : pointer.current.x,
    py: reduced ? 0 : pointer.current.y,
    scroll,
  };
}

class BackgroundBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    if (import.meta.env.DEV) {
      console.warn('Three.js backdrop disabled:', error?.message || error);
    }
  }

  render() {
    if (this.state.failed) return null;
    return this.props.children;
  }
}

function MovingBackdrop({ reduced }) {
  const uniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

  useFrame((_, delta) => {
    if (reduced) return;
    uniforms.uTime.value += Math.min(delta, 0.05);
  });

  return (
    <mesh position={[0, 0, -8]} scale={[40, 26, 1]} renderOrder={-10} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={BACKDROP_VERTEX}
        fragmentShader={BACKDROP_FRAGMENT}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

function createGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255, 243, 214, 1)');
  gradient.addColorStop(0.22, 'rgba(255, 208, 138, 0.72)');
  gradient.addColorStop(0.52, 'rgba(255, 164, 86, 0.2)');
  gradient.addColorStop(1, 'rgba(255, 148, 70, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function Beam({ start, end, radius, material, radialSegments = 8 }) {
  const { position, rotation, length } = useMemo(() => {
    const direction = new THREE.Vector3().subVectors(end, start);
    const len = direction.length();
    const midpoint = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.clone().normalize(),
    );
    const euler = new THREE.Euler().setFromQuaternion(quaternion);
    return {
      position: [midpoint.x, midpoint.y, midpoint.z],
      rotation: [euler.x, euler.y, euler.z],
      length: len,
    };
  }, [start, end]);

  return (
    <mesh position={position} rotation={rotation} material={material}>
      <cylinderGeometry args={[radius, radius, length, radialSegments]} />
    </mesh>
  );
}

const LANTERN_PIVOT_DROP = 3.15;

function HangingLantern({ reduced, pointer, glowTexture }) {
  const pivot = useRef(null);
  const pendant = useRef(null);
  const halo = useRef(null);
  const light = useRef(null);
  const ready = useRef(false);

  const mats = useMemo(() => ({
    brass: new THREE.MeshStandardMaterial({
      color: '#c88d3f',
      metalness: 0.95,
      roughness: 0.2,
      envMapIntensity: 1.55,
      side: THREE.DoubleSide,
    }),
    brassLight: new THREE.MeshStandardMaterial({
      color: '#e4b66a',
      metalness: 0.92,
      roughness: 0.18,
      envMapIntensity: 1.55,
    }),
    copper: new THREE.MeshStandardMaterial({
      color: '#b55d38',
      metalness: 0.72,
      roughness: 0.32,
      envMapIntensity: 1.1,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: '#ffcf8a',
      emissive: '#ff9f45',
      emissiveIntensity: 0.6,
      transparent: true,
      opacity: 0.3,
      roughness: 0.22,
      metalness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    core: new THREE.MeshStandardMaterial({
      color: '#ffe7bd',
      emissive: '#ffb25c',
      emissiveIntensity: 1.9,
      roughness: 0.5,
      toneMapped: false,
    }),
  }), []);

  const geos = useMemo(() => ({
    dome: new THREE.LatheGeometry([
      [0.6, 0.9], [0.665, 0.93], [0.72, 1.02], [0.72, 1.16], [0.62, 1.38],
      [0.45, 1.56], [0.25, 1.73], [0.11, 1.84], [0.015, 1.9],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 44),
    base: new THREE.LatheGeometry([
      [0.0, -1.3], [0.14, -1.24], [0.22, -1.14], [0.16, -1.03],
      [0.35, -0.95], [0.46, -0.85], [0.5, -0.78], [0.47, -0.72],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 36),
    glass: new THREE.CylinderGeometry(0.575, 0.435, 1.54, 16, 1, true),
    topRing: new THREE.TorusGeometry(0.61, 0.045, 12, 64),
    midRing: new THREE.TorusGeometry(0.75, 0.032, 10, 64),
    bottomRing: new THREE.TorusGeometry(0.46, 0.042, 12, 56),
    chainLink: new THREE.TorusGeometry(0.062, 0.021, 8, 18),
    bead: new THREE.SphereGeometry(0.075, 14, 10),
    finial: new THREE.SphereGeometry(0.13, 20, 14),
    flame: new THREE.SphereGeometry(0.24, 24, 16),
    collar: new THREE.CylinderGeometry(0.3, 0.38, 0.1, 28),
  }), []);

  useDispose(useMemo(() => [...Object.values(mats), ...Object.values(geos)], [mats, geos]));

  const ribs = useMemo(() => {
    const levels = [
      { y: 0.9, r: 0.61 },
      { y: 0.08, r: 0.75 },
      { y: -0.72, r: 0.46 },
    ];
    const segments = [];
    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * Math.PI * 2;
      for (let level = 0; level < levels.length - 1; level += 1) {
        const from = levels[level];
        const to = levels[level + 1];
        segments.push({
          key: `${index}-${level}`,
          start: new THREE.Vector3(Math.cos(angle) * from.r, from.y, Math.sin(angle) * from.r),
          end: new THREE.Vector3(Math.cos(angle) * to.r, to.y, Math.sin(angle) * to.r),
        });
      }
    }
    return segments;
  }, []);

  const chainLinks = useMemo(() => {
    const links = [];
    for (let y = 2.08; y < LANTERN_PIVOT_DROP - 0.04; y += 0.105) links.push(y);
    return links;
  }, []);

  const tasselStrands = useMemo(() => (
    Array.from({ length: 7 }, (_, index) => {
      const angle = (index / 7) * Math.PI * 2;
      return {
        start: new THREE.Vector3(Math.cos(angle) * 0.06, -1.6, Math.sin(angle) * 0.06),
        end: new THREE.Vector3(Math.cos(angle) * 0.2, -2.12, Math.sin(angle) * 0.2),
        bead: [Math.cos(angle) * 0.2, -2.14, Math.sin(angle) * 0.2],
        material: index % 2 === 0 ? mats.brass : mats.copper,
      };
    })
  ), [mats]);

  useFrame((state) => {
    const node = pivot.current;
    if (!node) return;
    const { width: viewWidth, height: viewHeight } = state.viewport;
    const small = state.size.width < 700;
    const medium = state.size.width < 1100;
    const { px, py, scroll } = getParallax(pointer, reduced);
    const t = reduced ? 0 : state.clock.elapsedTime;

    const targetScale = small ? 0.52 : medium ? 0.72 : 0.84;
    const centerX = (small ? viewWidth * 0.445 : medium ? viewWidth * 0.35 : Math.min(viewWidth * 0.355, 4.55)) + px * 0.16;
    const centerY = viewHeight * (small ? 0.205 : medium ? 0.2 : 0.185) + py * 0.13 - scroll * 0.26;

    const snap = !ready.current;
    ready.current = true;
    node.position.x = snap ? centerX : THREE.MathUtils.lerp(node.position.x, centerX, 0.07);
    node.position.y = snap
      ? centerY + LANTERN_PIVOT_DROP * targetScale
      : THREE.MathUtils.lerp(node.position.y, centerY + LANTERN_PIVOT_DROP * targetScale, 0.07);

    if (pendant.current) {
      const currentScale = snap
        ? targetScale
        : THREE.MathUtils.lerp(pendant.current.scale.x, targetScale, 0.08);
      pendant.current.scale.setScalar(currentScale);
      pendant.current.position.y = -LANTERN_PIVOT_DROP * currentScale;
    }

    if (reduced) {
      node.rotation.set(0.02, 0, -0.04);
    } else {
      node.rotation.z = -0.03 + Math.sin(t * 0.5) * 0.05 - px * 0.025;
      node.rotation.x = Math.sin(t * 0.37) * 0.035 + py * 0.02;
      node.rotation.y = Math.cos(t * 0.29) * 0.05;
    }

    const flare = reduced ? 0 : Math.sin(t * 2.1) * 1.2 + Math.sin(t * 3.7) * 0.45;
    mats.core.emissiveIntensity = 1.9 + flare * 0.18;
    if (light.current) light.current.intensity = 9 + flare * 1.5;
    if (halo.current) halo.current.opacity = 0.28 + flare * 0.02;
  });

  return (
    <group ref={pivot} position={[4.4, 5.2, 0.3]}>
      <group ref={pendant} position={[0, -LANTERN_PIVOT_DROP, 0]}>
        {chainLinks.map((y, index) => (
          <mesh
            key={y}
            geometry={geos.chainLink}
            material={index % 2 === 0 ? mats.brass : mats.brassLight}
            position={[0, y, 0]}
            rotation={[0, index % 2 === 0 ? 0 : Math.PI / 2, 0]}
          />
        ))}

        <mesh geometry={geos.dome} material={mats.brass} />
        <mesh geometry={geos.collar} material={mats.brassLight} position={[0, 0.9, 0]} />
        <mesh geometry={geos.topRing} material={mats.brass} position={[0, 1.06, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={geos.midRing} material={mats.brassLight} position={[0, 0.08, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={geos.bottomRing} material={mats.brass} position={[0, -0.72, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={geos.base} material={mats.brass} />

        {ribs.map(({ key, start, end }) => (
          <Beam key={key} start={start} end={end} radius={0.027} material={mats.brass} />
        ))}

        <mesh geometry={geos.glass} material={mats.glass} position={[0, 0.09, 0]} renderOrder={1} />
        <mesh geometry={geos.flame} material={mats.core} position={[0, 0.09, 0]} scale={[1, 1.55, 1]} />
        <mesh geometry={geos.collar} material={mats.brassLight} position={[0, -0.46, 0]} scale={[0.6, 0.9, 0.6]} />

        <mesh geometry={geos.finial} material={mats.brassLight} position={[0, 1.98, 0]} />
        <mesh geometry={geos.bead} material={mats.copper} position={[0, 2.1, 0]} />
        <mesh geometry={geos.finial} material={mats.copper} position={[0, -1.38, 0]} scale={[0.85, 0.85, 0.85]} />
        <mesh geometry={geos.bead} material={mats.brassLight} position={[0, -1.5, 0]} scale={[0.9, 0.9, 0.9]} />

        {tasselStrands.map((strand, index) => (
          <React.Fragment key={index}>
            <Beam start={strand.start} end={strand.end} radius={0.016} material={strand.material} radialSegments={6} />
            <mesh geometry={geos.bead} material={strand.material} position={strand.bead} scale={[0.62, 0.62, 0.62]} />
          </React.Fragment>
        ))}

        <sprite position={[0, 0.1, 0.05]} scale={[3.5, 3.5, 1]}>
          <spriteMaterial
            ref={halo}
            map={glowTexture}
            color="#ffd596"
            transparent
            opacity={0.28}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
        <pointLight ref={light} position={[0, 0.1, 0.55]} color="#ffc27c" intensity={9} distance={5.5} decay={2} />
      </group>
    </group>
  );
}

function BanquetChair({ angle, geos, mats }) {
  const radius = 1.68;
  return (
    <group
      position={[Math.cos(angle) * radius, 0, Math.sin(angle) * radius]}
      rotation={[0, Math.PI / 2 - angle, 0]}
    >
      <mesh geometry={geos.chairSeat} material={mats.velvet} position={[0, 0.25, 0]} />
      <mesh geometry={geos.chairPost} material={mats.brass} position={[-0.285, 0.47, 0.25]} />
      <mesh geometry={geos.chairPost} material={mats.brass} position={[0.285, 0.47, 0.25]} />
      <mesh geometry={geos.chairArch} material={mats.brassLight} position={[0, 0.68, 0.25]} />
      <mesh geometry={geos.chairArch} material={mats.velvet} position={[0, 0.68, 0.235]} scale={[0.84, 0.84, 0.84]} />
      <mesh geometry={geos.chairLeg} material={mats.brassDark} position={[-0.19, 0.11, -0.15]} />
      <mesh geometry={geos.chairLeg} material={mats.brassDark} position={[0.19, 0.11, -0.15]} />
      <mesh geometry={geos.chairLeg} material={mats.brassDark} position={[-0.19, 0.11, 0.16]} />
      <mesh geometry={geos.chairLeg} material={mats.brassDark} position={[0.19, 0.11, 0.16]} />
    </group>
  );
}

function BanquetTable({ reduced, pointer }) {
  const outer = useRef(null);
  const spinner = useRef(null);
  const ready = useRef(false);

  const mats = useMemo(() => ({
    brass: new THREE.MeshStandardMaterial({
      color: '#c78f43',
      metalness: 0.94,
      roughness: 0.23,
      envMapIntensity: 1.4,
      side: THREE.DoubleSide,
    }),
    brassLight: new THREE.MeshStandardMaterial({
      color: '#e0b168',
      metalness: 0.92,
      roughness: 0.2,
      envMapIntensity: 1.4,
    }),
    brassDark: new THREE.MeshStandardMaterial({
      color: '#a97735',
      metalness: 0.88,
      roughness: 0.32,
      envMapIntensity: 1.15,
    }),
    cloth: new THREE.MeshStandardMaterial({
      color: '#faf3e7',
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.55,
      side: THREE.DoubleSide,
    }),
    porcelain: new THREE.MeshStandardMaterial({
      color: '#fffbf2',
      roughness: 0.34,
      metalness: 0.04,
      envMapIntensity: 0.8,
    }),
    velvet: new THREE.MeshStandardMaterial({
      color: '#b9583a',
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.5,
    }),
    leaf: new THREE.MeshStandardMaterial({
      color: '#53725a',
      roughness: 0.62,
      metalness: 0.04,
      envMapIntensity: 0.55,
    }),
    marigoldA: new THREE.MeshStandardMaterial({
      color: '#e27d29',
      roughness: 0.56,
      metalness: 0.05,
      envMapIntensity: 0.55,
    }),
    marigoldB: new THREE.MeshStandardMaterial({
      color: '#ecad40',
      roughness: 0.56,
      metalness: 0.05,
      envMapIntensity: 0.55,
    }),
    coral: new THREE.MeshStandardMaterial({
      color: '#d05b3c',
      roughness: 0.58,
      metalness: 0.05,
      envMapIntensity: 0.55,
    }),
  }), []);

  const geos = useMemo(() => ({
    top: new THREE.CylinderGeometry(1.1, 1.1, 0.07, 64),
    drape: new THREE.CylinderGeometry(1.1, 1.18, 0.36, 64, 1, true),
    topRim: new THREE.TorusGeometry(1.115, 0.024, 12, 96),
    hemRim: new THREE.TorusGeometry(1.172, 0.018, 10, 96),
    pedestal: new THREE.CylinderGeometry(0.16, 0.3, 0.62, 28),
    pedestalRing: new THREE.TorusGeometry(0.21, 0.03, 10, 40),
    foot: new THREE.CylinderGeometry(0.46, 0.56, 0.1, 36),
    footRim: new THREE.TorusGeometry(0.55, 0.03, 10, 48),
    plate: new THREE.CylinderGeometry(0.135, 0.16, 0.02, 24),
    plateRim: new THREE.TorusGeometry(0.148, 0.012, 8, 24),
    vase: new THREE.LatheGeometry([
      [0.0, 0.0], [0.16, 0.0], [0.19, 0.04], [0.1, 0.1], [0.065, 0.22],
      [0.11, 0.34], [0.18, 0.42], [0.2, 0.48], [0.17, 0.5],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 28),
    chairSeat: new THREE.CylinderGeometry(0.265, 0.29, 0.09, 24),
    chairPost: new THREE.CylinderGeometry(0.024, 0.028, 0.42, 8),
    chairArch: new THREE.TorusGeometry(0.285, 0.05, 10, 28, Math.PI),
    chairLeg: new THREE.CylinderGeometry(0.021, 0.03, 0.28, 8),
    blossom: new THREE.IcosahedronGeometry(1, 1),
    leaf: new THREE.SphereGeometry(1, 10, 7),
  }), []);

  useDispose(useMemo(() => [...Object.values(mats), ...Object.values(geos)], [mats, geos]));

  const settings = useMemo(() => (
    Array.from({ length: 8 }, (_, index) => {
      const angle = (index / 8) * Math.PI * 2 + Math.PI / 8;
      return {
        plate: [Math.cos(angle) * 0.78, 0.582, Math.sin(angle) * 0.78],
        rim: [Math.cos(angle) * 0.78, 0.59, Math.sin(angle) * 0.78],
      };
    })
  ), []);

  const chairAngles = useMemo(() => (
    Array.from({ length: 8 }, (_, index) => (index / 8) * Math.PI * 2 + Math.PI / 8)
  ), []);

  const bouquet = useMemo(() => {
    const random = mulberry32(7701);
    const key = (index) => (index === 0 ? 'marigoldB' : index % 4 === 0 ? 'coral' : index % 2 === 0 ? 'marigoldB' : 'marigoldA');
    return Array.from({ length: 17 }, (_, index) => {
      const angle = random() * Math.PI * 2;
      const radius = index === 0 ? 0 : 0.09 + random() * 0.27;
      const height = index === 0 ? 1.24 : 0.96 + random() * 0.28;
      const size = index === 0 ? 0.13 : 0.068 + random() * 0.058;
      return {
        position: [Math.cos(angle) * radius, height, Math.sin(angle) * radius * 0.86],
        rotation: [random() * 3, random() * 3, random() * 3],
        scale: [size, size * 0.86, size],
        mat: key(index),
      };
    });
  }, []);

  const leaves = useMemo(() => {
    const random = mulberry32(9917);
    return Array.from({ length: 8 }, (_, index) => {
      const angle = (index / 8) * Math.PI * 2 + random() * 0.5;
      const radius = 0.22 + random() * 0.16;
      return {
        position: [Math.cos(angle) * radius, 1.02 + random() * 0.14, Math.sin(angle) * radius],
        rotation: [0.25 - random() * 0.5, -angle, 0.35 - random() * 0.7],
        scale: [0.16 + random() * 0.05, 0.028, 0.075],
      };
    });
  }, []);

  useFrame((state) => {
    const node = outer.current;
    if (!node) return;
    const { width: viewWidth, height: viewHeight } = state.viewport;
    const small = state.size.width < 700;
    const medium = state.size.width < 1100;
    const { px, py, scroll } = getParallax(pointer, reduced);
    const t = reduced ? 0 : state.clock.elapsedTime;

    const targetScale = small ? 0.47 : medium ? 0.68 : 0.87;
    const targetX = (small ? -viewWidth * 0.34 : medium ? -viewWidth * 0.375 : -Math.min(viewWidth * 0.395, 4.95)) + px * 0.22;
    const targetY = -viewHeight * (small ? 0.285 : medium ? 0.325 : 0.33) + py * 0.16 - scroll * 0.24;

    const snap = !ready.current;
    ready.current = true;
    node.position.x = snap ? targetX : THREE.MathUtils.lerp(node.position.x, targetX, 0.07);
    node.position.y = snap ? targetY : THREE.MathUtils.lerp(node.position.y, targetY, 0.07);
    node.scale.setScalar(snap ? targetScale : THREE.MathUtils.lerp(node.scale.x, targetScale, 0.08));

    if (reduced) {
      node.rotation.set(0.5, 0.3, -0.06);
    } else {
      node.rotation.x = 0.52 + Math.sin(t * 0.23) * 0.055 + py * 0.05;
      node.rotation.z = -0.07 + Math.cos(t * 0.19) * 0.035;
      node.rotation.y = -0.25 + px * 0.14 + Math.sin(t * 0.16) * 0.05;
    }

    if (spinner.current) spinner.current.rotation.y = reduced ? 0.35 : t * 0.12;
  });

  return (
    <group ref={outer} position={[-4.9, -2.5, -0.15]}>
      <group ref={spinner}>
        <mesh geometry={geos.top} material={mats.cloth} position={[0, 0.525, 0]} />
        <mesh geometry={geos.drape} material={mats.cloth} position={[0, 0.36, 0]} />
        <mesh geometry={geos.topRim} material={mats.brass} position={[0, 0.555, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={geos.hemRim} material={mats.brassLight} position={[0, 0.185, 0]} rotation={[Math.PI / 2, 0, 0]} />

        <mesh geometry={geos.pedestal} material={mats.brass} position={[0, -0.06, 0]} />
        <mesh geometry={geos.pedestalRing} material={mats.brassLight} position={[0, 0.12, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={geos.foot} material={mats.brassDark} position={[0, -0.43, 0]} />
        <mesh geometry={geos.footRim} material={mats.brass} position={[0, -0.43, 0]} rotation={[Math.PI / 2, 0, 0]} />

        {settings.map((setting, index) => (
          <React.Fragment key={index}>
            <mesh geometry={geos.plate} material={mats.porcelain} position={setting.plate} />
            <mesh geometry={geos.plateRim} material={mats.brassLight} position={setting.rim} rotation={[Math.PI / 2, 0, 0]} />
          </React.Fragment>
        ))}

        <mesh geometry={geos.vase} material={mats.brass} position={[0, 0.56, 0]} />
        {leaves.map((leaf, index) => (
          <mesh
            key={`leaf-${index}`}
            geometry={geos.leaf}
            material={mats.leaf}
            position={leaf.position}
            rotation={leaf.rotation}
            scale={leaf.scale}
          />
        ))}
        {bouquet.map((flower, index) => (
          <mesh
            key={`flower-${index}`}
            geometry={geos.blossom}
            material={mats[flower.mat]}
            position={flower.position}
            rotation={flower.rotation}
            scale={flower.scale}
          />
        ))}

        {chairAngles.map((angle, index) => (
          <BanquetChair key={index} angle={angle} geos={geos} mats={mats} />
        ))}
      </group>
    </group>
  );
}

function createBlossomGeometry() {
  const parts = [];
  const add = (geometry) => {
    const prepared = geometry.index ? geometry.toNonIndexed() : geometry;
    if (prepared !== geometry) geometry.dispose();
    prepared.deleteAttribute('uv');
    parts.push(prepared);
  };

  const core = new THREE.IcosahedronGeometry(0.52, 1);
  core.scale(1, 0.8, 1);
  add(core);

  for (let index = 0; index < 9; index += 1) {
    const angle = (index / 9) * Math.PI * 2;
    const petal = new THREE.SphereGeometry(0.28, 7, 5);
    petal.scale(1.18, 0.36, 0.74);
    petal.rotateZ(0.38 + (index % 2 ? 0.14 : -0.08));
    petal.rotateY(-angle);
    petal.translate(Math.cos(angle) * 0.33, -0.05 + (index % 2 ? 0.05 : 0), Math.sin(angle) * 0.33);
    add(petal);
  }

  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2 + 0.4;
    const petal = new THREE.SphereGeometry(0.22, 6, 5);
    petal.scale(1.05, 0.5, 0.7);
    petal.rotateZ(0.75);
    petal.rotateY(-angle);
    petal.translate(Math.cos(angle) * 0.18, 0.14, Math.sin(angle) * 0.18);
    add(petal);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  return merged;
}

function FloatingBotanicals({ reduced, pointer }) {
  const blossomsRef = useRef(null);
  const leavesRef = useRef(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const blossomGeometry = useMemo(() => createBlossomGeometry(), []);
  const leafGeometry = useMemo(() => new THREE.SphereGeometry(1, 8, 6), []);

  useDispose(useMemo(() => [blossomGeometry, leafGeometry], [blossomGeometry, leafGeometry]));

  const blossoms = useMemo(() => {
    const random = mulberry32(20261217);
    return Array.from({ length: 24 }, (_, index) => ({
      base: new THREE.Vector3(
        (random() * 2 - 1) * 7.2,
        (random() * 2 - 1) * 4.4,
        -2.8 + random() * 3.8,
      ),
      scale: 0.07 + random() * 0.115,
      speed: 0.14 + random() * 0.24,
      phase: random() * Math.PI * 2,
      amp: 0.2 + random() * 0.46,
      spin: 0.1 + random() * 0.36,
      depth: random(),
      colour: BLOSSOM_COLOURS[index % BLOSSOM_COLOURS.length],
    }));
  }, []);

  const leaves = useMemo(() => {
    const random = mulberry32(8461);
    return Array.from({ length: 9 }, (_, index) => ({
      base: new THREE.Vector3(
        (random() * 2 - 1) * 7.0,
        (random() * 2 - 1) * 4.2,
        -2.4 + random() * 3.4,
      ),
      scale: 0.075 + random() * 0.075,
      speed: 0.1 + random() * 0.18,
      phase: random() * Math.PI * 2,
      amp: 0.22 + random() * 0.4,
      spin: 0.08 + random() * 0.2,
      colour: LEAF_COLOURS[index % LEAF_COLOURS.length],
    }));
  }, []);

  useLayoutEffect(() => {
    const colour = new THREE.Color();
    if (blossomsRef.current) {
      blossoms.forEach((blossom, index) => {
        colour.set(blossom.colour);
        blossomsRef.current.setColorAt(index, colour);
      });
      if (blossomsRef.current.instanceColor) blossomsRef.current.instanceColor.needsUpdate = true;
    }
    if (leavesRef.current) {
      leaves.forEach((leaf, index) => {
        colour.set(leaf.colour);
        leavesRef.current.setColorAt(index, colour);
      });
      if (leavesRef.current.instanceColor) leavesRef.current.instanceColor.needsUpdate = true;
    }
  }, [blossoms, leaves]);

  useFrame((state) => {
    const blossomMesh = blossomsRef.current;
    const leafMesh = leavesRef.current;
    if (!blossomMesh || !leafMesh) return;

    const t = reduced ? 0 : state.clock.elapsedTime;
    const spread = Math.min(state.viewport.width / 12.8, 1);
    const { px, py } = getParallax(pointer, reduced);

    blossoms.forEach((blossom, index) => {
      if (reduced) {
        dummy.position.set(blossom.base.x * spread, blossom.base.y, blossom.base.z);
        dummy.rotation.set(blossom.phase, blossom.phase * 0.6, blossom.phase * 0.4);
      } else {
        const x = blossom.base.x * spread
          + Math.sin(t * blossom.speed + blossom.phase) * blossom.amp * spread
          + px * (0.14 + blossom.depth * 0.34);
        const y = blossom.base.y
          + Math.cos(t * blossom.speed * 0.82 + blossom.phase) * blossom.amp * 0.65
          + py * (0.08 + blossom.depth * 0.2);
        dummy.position.set(x, y, blossom.base.z);
        dummy.rotation.set(
          t * blossom.spin + blossom.phase,
          t * blossom.spin * 0.7 + blossom.phase * 1.3,
          Math.sin(t * 0.38 + blossom.phase) * 0.7,
        );
      }
      dummy.scale.setScalar(blossom.scale);
      dummy.updateMatrix();
      blossomMesh.setMatrixAt(index, dummy.matrix);
    });
    blossomMesh.instanceMatrix.needsUpdate = true;

    leaves.forEach((leaf, index) => {
      if (reduced) {
        dummy.position.set(leaf.base.x * spread, leaf.base.y, leaf.base.z);
        dummy.rotation.set(leaf.phase * 0.4, leaf.phase, leaf.phase * 0.6);
      } else {
        const x = leaf.base.x * spread
          + Math.cos(t * leaf.speed + leaf.phase) * leaf.amp * spread
          + px * (0.12 + leaf.scale * 2.4);
        const y = leaf.base.y
          + Math.sin(t * leaf.speed * 0.9 + leaf.phase) * leaf.amp * 0.55
          + py * (0.07 + leaf.scale * 1.4);
        dummy.position.set(x, y, leaf.base.z);
        dummy.rotation.set(
          Math.sin(t * 0.3 + leaf.phase) * 0.8,
          t * leaf.spin + leaf.phase,
          t * leaf.spin * 0.8 + leaf.phase,
        );
      }
      dummy.scale.set(leaf.scale * 1.35, leaf.scale * 0.25, leaf.scale * 0.72);
      dummy.updateMatrix();
      leafMesh.setMatrixAt(index, dummy.matrix);
    });
    leafMesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={blossomsRef} args={[blossomGeometry, null, blossoms.length]} frustumCulled={false}>
        <meshStandardMaterial roughness={0.55} metalness={0.12} envMapIntensity={0.7} />
      </instancedMesh>
      <instancedMesh ref={leavesRef} args={[leafGeometry, null, leaves.length]} frustumCulled={false}>
        <meshStandardMaterial roughness={0.68} metalness={0.04} envMapIntensity={0.5} />
      </instancedMesh>
    </>
  );
}

const DIYAS = [
  { fx: -0.49, fy: 0.34, z: 0.45, scale: 0.8, phase: 0.4 },
  { fx: -0.455, fy: -0.1, z: 0.6, scale: 0.72, phase: 2.2 },
  { fx: 0.46, fy: -0.16, z: 0.5, scale: 0.78, phase: 4.0 },
  { fx: 0.28, fy: -0.43, z: 0.75, scale: 0.66, phase: 5.4 },
];

function FloatingDiyas({ reduced, pointer, glowTexture }) {
  const groups = useRef([]);
  const flames = useRef([]);
  const halos = useRef([]);

  const mats = useMemo(() => ({
    clay: new THREE.MeshStandardMaterial({
      color: '#b25f3c',
      roughness: 0.52,
      metalness: 0.1,
      envMapIntensity: 0.7,
      side: THREE.DoubleSide,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: '#d3a055',
      metalness: 0.9,
      roughness: 0.24,
      envMapIntensity: 1.25,
    }),
    wick: new THREE.MeshStandardMaterial({
      color: '#3d2a1e',
      roughness: 0.9,
    }),
    flameOuter: new THREE.MeshBasicMaterial({ color: '#ffad42', toneMapped: false }),
    flameInner: new THREE.MeshBasicMaterial({ color: '#fff0c4', toneMapped: false }),
  }), []);

  const geos = useMemo(() => ({
    bowl: new THREE.LatheGeometry([
      [0.0, -0.16], [0.12, -0.155], [0.23, -0.1], [0.31, -0.01], [0.33, 0.05],
      [0.31, 0.075], [0.285, 0.045], [0.22, -0.03], [0.1, -0.075], [0.0, -0.08],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 32),
    rim: new THREE.TorusGeometry(0.31, 0.014, 8, 40),
    wick: new THREE.CylinderGeometry(0.012, 0.018, 0.075, 6),
    flameOuter: new THREE.ConeGeometry(0.075, 0.24, 12),
    flameInner: new THREE.ConeGeometry(0.034, 0.14, 10),
  }), []);

  useDispose(useMemo(() => [...Object.values(mats), ...Object.values(geos)], [mats, geos]));

  useFrame((state) => {
    const { width: viewWidth, height: viewHeight } = state.viewport;
    const small = state.size.width < 700;
    const medium = state.size.width < 1100;
    const { px, py, scroll } = getParallax(pointer, reduced);
    const t = reduced ? 0 : state.clock.elapsedTime;
    const viewScale = small ? 0.5 : medium ? 0.72 : 0.88;

    DIYAS.forEach((diya, index) => {
      const group = groups.current[index];
      if (!group) return;
      const bob = reduced ? 0 : Math.sin(t * 0.55 + diya.phase) * 0.13;
      const sway = reduced ? 0 : Math.sin(t * 0.34 + diya.phase) * 0.11;
      group.position.set(
        diya.fx * viewWidth + sway + px * 0.13,
        diya.fy * viewHeight + bob + py * 0.09 - scroll * 0.18,
        diya.z,
      );
      group.rotation.set(
        reduced ? 0.05 : Math.sin(t * 0.42 + diya.phase) * 0.07,
        reduced ? 0.3 : t * 0.08 + diya.phase,
        reduced ? 0 : Math.sin(t * 0.5 + diya.phase) * 0.08,
      );
      group.scale.setScalar(diya.scale * viewScale);

      const flame = flames.current[index];
      if (flame) {
        const flicker = reduced ? 1 : 0.9 + Math.sin(t * 7 + diya.phase) * 0.11 + Math.sin(t * 11.5 + diya.phase * 2) * 0.05;
        flame.scale.set(1 + (flicker - 1) * 0.35, flicker, 1 + (flicker - 1) * 0.35);
      }
      const halo = halos.current[index];
      if (halo) halo.opacity = reduced ? 0.42 : 0.42 + Math.sin(t * 5.2 + diya.phase) * 0.05;
    });
  });

  return (
    <>
      {DIYAS.map((diya, index) => (
        <group
          key={index}
          ref={(node) => { groups.current[index] = node; }}
          position={[0, 0, diya.z]}
        >
          <mesh geometry={geos.bowl} material={mats.clay} />
          <mesh geometry={geos.rim} material={mats.brass} position={[0, 0.062, 0]} rotation={[Math.PI / 2, 0, 0]} />
          <mesh geometry={geos.wick} material={mats.wick} position={[0, 0.06, 0.04]} rotation={[0.25, 0, 0]} />
          <group ref={(node) => { flames.current[index] = node; }} position={[0, 0.085, 0.04]}>
            <mesh geometry={geos.flameOuter} material={mats.flameOuter} position={[0, 0.11, 0]} />
            <mesh geometry={geos.flameInner} material={mats.flameInner} position={[0, 0.08, 0.01]} />
          </group>
          <sprite position={[0, 0.16, 0.03]} scale={[1.55, 1.55, 1]}>
            <spriteMaterial
              ref={(material) => { halos.current[index] = material; }}
              map={glowTexture}
              color="#ffd08a"
              transparent
              opacity={0.42}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        </group>
      ))}
    </>
  );
}

export default function ThreeBackground() {
  const reduced = usePrefersReducedMotion();
  const [supported] = useState(webglAvailable);
  const [dpr] = useState(() => [1, window.innerWidth < 700 ? 1.2 : 1.5]);
  const pointer = useRef({ x: 0, y: 0 });
  const glowTexture = useMemo(() => createGlowTexture(), []);

  useEffect(() => () => glowTexture.dispose(), [glowTexture]);

  useEffect(() => {
    function handlePointerMove(event) {
      pointer.current.x = (event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      pointer.current.y = -((event.clientY / Math.max(window.innerHeight, 1)) * 2 - 1);
    }
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, []);

  if (!supported) return null;

  return (
    <div className="three-backdrop" aria-hidden="true">
      <BackgroundBoundary>
        <Canvas
          dpr={dpr}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          camera={{ position: [0, 0, 10], fov: 42, near: 0.1, far: 60 }}
        >
          <color attach="background" args={['#f6efe3']} />
          <MovingBackdrop reduced={reduced} />
          <ambientLight intensity={0.68} />
          <directionalLight position={[4, 6, 7]} intensity={2.6} color="#ffe9c9" />
          <directionalLight position={[-5, 1, 5]} intensity={1.15} color="#ffd4ba" />
          <directionalLight position={[1, -4, 5]} intensity={0.5} color="#ffe2c4" />
          <Environment resolution={64}>
            <Lightformer
              form="rect"
              intensity={4.4}
              position={[0, 5, -1]}
              rotation-x={Math.PI / 2}
              scale={[11, 5, 1]}
              color="#fff3dc"
            />
            <Lightformer form="circle" intensity={3.4} position={[-5.5, 2.2, 2]} scale={4.5} color="#ffd6a2" />
            <Lightformer
              form="rect"
              intensity={2.4}
              position={[5.5, 0.5, 2]}
              rotation-y={-Math.PI / 2}
              scale={[7, 7, 1]}
              color="#f7c6a8"
            />
            <Lightformer
              form="rect"
              intensity={3}
              position={[-3.5, 0, 5]}
              rotation-y={0.5}
              scale={[2.4, 6, 1]}
              color="#ffe2b0"
            />
            <Lightformer form="circle" intensity={1.5} position={[1, -4, 2]} scale={4.5} color="#c3d7c8" />
          </Environment>
          <HangingLantern reduced={reduced} pointer={pointer} glowTexture={glowTexture} />
          <BanquetTable reduced={reduced} pointer={pointer} />
          <FloatingBotanicals reduced={reduced} pointer={pointer} />
          <FloatingDiyas reduced={reduced} pointer={pointer} glowTexture={glowTexture} />
        </Canvas>
      </BackgroundBoundary>
    </div>
  );
}
