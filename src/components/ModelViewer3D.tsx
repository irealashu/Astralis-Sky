/**
 * Interactive 3D Model & Planet Preview Canvas for ObjectInspector.
 * Renders:
 *  - Real Stellarium .glb 3D models (Pluto, Ceres, Vesta, Bennu, ISS, Hubble, JWST, Voyager, Comet) via GLTFLoader
 *  - Real 3D HEALPix-textured planets & Moon (with normal map & Saturn's 3D rings)
 * Supports pointer drag-to-orbit inspection with smooth auto-rotation.
 */
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SolarBodyId } from '../astronomy/solarSystem';
import { createHealpixSphereGeometry, loadHealpixTileTextures } from '../engine/HealpixSphere';

interface ModelViewer3DProps {
  glbUrl?: string;
  planetId?: SolarBodyId;
  nightMode: boolean;
}

export const ModelViewer3D: React.FC<ModelViewer3DProps> = ({ glbUrl, planetId, nightMode }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (!glbUrl && !planetId) return;

    setLoading(true);
    const width = container.clientWidth || 260;
    const height = 168;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = glbUrl ? 1.05 : 0.92;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    let pmrem: THREE.PMREMGenerator | null = null;
    let envTex: THREE.Texture | null = null;
    if (glbUrl) {
      // Only apply studio PBR reflections to metallic .glb spacecraft (JWST, ISS, Hubble, etc.)
      // Planets use direct space sunlight so cloud textures & surface details never wash out white.
      pmrem = new THREE.PMREMGenerator(renderer);
      envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.85;
    }

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 100);
    const camZ = planetId === 'saturn' ? 5.1 : 4.15;
    camera.position.set(0, planetId === 'saturn' ? 0.65 : 0.15, camZ);
    camera.lookAt(0, 0, 0);

    const keyLight = new THREE.DirectionalLight(
      nightMode ? 0xff4444 : 0xfff8eb,
      glbUrl ? 2.4 : 1.75
    );
    keyLight.position.set(4.5, 2.2, 3.2);
    const rimLight = new THREE.DirectionalLight(
      nightMode ? 0x661111 : 0x60a5fa,
      glbUrl ? 0.8 : 0.2
    );
    rimLight.position.set(-4, -1.2, -3);
    const ambLight = new THREE.AmbientLight(
      nightMode ? 0x330808 : 0x334155,
      glbUrl ? 0.65 : 0.22
    );
    scene.add(keyLight, rimLight, ambLight);

    const pivot = new THREE.Group();
    scene.add(pivot);

    let disposed = false;
    const disposables: Array<() => void> = [];

    if (glbUrl) {
      const loader = new GLTFLoader();
      loader.load(
        glbUrl,
        (gltf) => {
          if (disposed) return;
          const model = gltf.scene;
          // Auto-center and normalize bounding sphere to fit viewport cleanly
          const box = new THREE.Box3().setFromObject(model);
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          const scale = 1.95 / maxDim;
          model.scale.setScalar(scale);
          model.position.sub(center.multiplyScalar(scale));
          pivot.add(model);
          setLoading(false);
        },
        undefined,
        () => {
          if (!disposed) setLoading(false);
        }
      );
    } else if (planetId) {
      const geo = createHealpixSphereGeometry({
        radius: planetId === 'saturn' ? 0.78 : 1.0,
        subdivisions: 16,
        frame: 'planet',
        inward: false,
      });
      const texs = loadHealpixTileTextures(`./assets/stellarium/planets/${planetId}`, { srgb: true });
      const normTexs =
        planetId === 'moon'
          ? loadHealpixTileTextures('./assets/stellarium/planets/moon-normal', { srgb: false })
          : new Array(12).fill(null);

      const mats = texs.map((t, i) =>
        planetId === 'sun'
          ? new THREE.MeshBasicMaterial({ map: t, color: nightMode ? 0xff4444 : 0xfff5d6 })
          : new THREE.MeshStandardMaterial({
              map: t,
              normalMap: planetId === 'moon' ? normTexs[i] : null,
              normalScale: planetId === 'moon' ? new THREE.Vector2(0.7, 0.7) : undefined,
              color: nightMode ? 0xff4444 : 0xffffff,
              roughness: planetId === 'moon' ? 0.94 : 0.78,
              metalness: 0.0,
            })
      );
      const mesh = new THREE.Mesh(geo, mats);
      if (planetId === 'saturn') {
        pivot.rotation.z = THREE.MathUtils.degToRad(24);
        pivot.rotation.x = THREE.MathUtils.degToRad(16);
        const rGeo = new THREE.RingGeometry(0.96, 1.85, 72, 1);
        const pos = rGeo.attributes.position as THREE.BufferAttribute;
        const uv = rGeo.attributes.uv as THREE.BufferAttribute;
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          const rNorm = THREE.MathUtils.clamp((v.length() - 0.96) / (1.85 - 0.96), 0, 1);
          uv.setXY(i, 0.5, 1.0 - rNorm);
        }
        rGeo.rotateX(-Math.PI / 2);
        const rTex = new THREE.TextureLoader().load('./assets/stellarium/textures/saturn_rings.png');
        rTex.colorSpace = THREE.SRGBColorSpace;
        const rMat = new THREE.MeshStandardMaterial({
          map: rTex,
          transparent: true,
          side: THREE.DoubleSide,
          roughness: 0.8,
          depthWrite: false,
          color: nightMode ? 0xff4444 : 0xffffff,
        });
        const ring = new THREE.Mesh(rGeo, rMat);
        pivot.add(ring);
        disposables.push(() => {
          rGeo.dispose();
          rTex.dispose();
          rMat.dispose();
        });
      }
      pivot.add(mesh);
      setLoading(false);
      disposables.push(() => {
        geo.dispose();
        mats.forEach((m) => m.dispose());
        texs.forEach((t) => t?.dispose());
        normTexs.forEach((t) => t?.dispose());
      });
    }

    // Interactive pointer drag to spin 3D model
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    let userDragged = false;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      userDragged = true;
      lastX = e.clientX;
      lastY = e.clientY;
      dom.style.cursor = 'grabbing';
      dom.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      pivot.rotation.y += dx * 0.012;
      pivot.rotation.x = THREE.MathUtils.clamp(pivot.rotation.x + dy * 0.012, -1.2, 1.2);
    };
    const onUp = () => {
      dragging = false;
      dom.style.cursor = 'grab';
    };
    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('pointermove', onMove);
    dom.addEventListener('pointerup', onUp);
    dom.addEventListener('pointercancel', onUp);

    let rafId = 0;
    const animate = () => {
      if (disposed) return;
      // Very gentle slow showcase drift until user manually orbits the 3D model
      if (!dragging && !userDragged) {
        pivot.rotation.y += 0.0012;
      }
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerup', onUp);
      dom.removeEventListener('pointercancel', onUp);
      disposables.forEach((fn) => fn());
      envTex?.dispose();
      pmrem?.dispose();
      renderer.dispose();
    };
  }, [glbUrl, planetId, nightMode]);

  return (
    <div className="relative w-full h-[168px] border-b border-white/8 bg-[#03050a] overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center text-[10px] font-mono text-slate-400 pointer-events-none">
          Loading 3D model…
        </div>
      )}
      <div className="absolute bottom-1.5 right-2 text-[9px] font-mono uppercase tracking-wider text-slate-400/80 pointer-events-none">
        Drag to rotate 3D
      </div>
    </div>
  );
};
