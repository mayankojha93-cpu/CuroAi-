import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { MOTION } from '../motion/config';
import { createWorldLandTester } from '../data/worldLandMask';

const HUBS = [
  { name: 'DELHI · IND · HQ', lat: 28.61, lon: 77.2 },
  { name: 'SYDNEY · AUS', lat: -33.87, lon: 151.21 },
  { name: 'LONDON · UK', lat: 51.5, lon: -0.12 },
  { name: 'NEW YORK · US', lat: 40.71, lon: -74.0 },
  { name: 'SINGAPORE · SG', lat: 1.35, lon: 103.82 },
  { name: 'TOKYO · JP', lat: 35.68, lon: 139.69 },
] as const;

function latLonToVec3(lat: number, lon: number, rad: number): THREE.Vector3 {
  const latRad = lat * (Math.PI / 180);
  const lonRad = lon * (Math.PI / 180);
  return new THREE.Vector3(
    rad * Math.cos(latRad) * Math.sin(lonRad),
    rad * Math.sin(latRad),
    rad * Math.cos(latRad) * Math.cos(lonRad)
  );
}

export const GlobeCanvas: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);
  const [activeHub, setActiveHub] = useState<string>('DELHI · IND · HQ');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setFallback(true);
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.z = 4.15;

    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    const radius = 1.48;

    // Transparent inner sphere (kept for raycasting cursor hover on the globe surface)
    const coreGeo = new THREE.SphereGeometry(radius * 0.985, 48, 48);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x111018,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    globeGroup.add(coreMesh);

    // High-density Fibonacci sphere continent dots using real-world coastlines + intro scatter-to-globe assembly
    const isLand = createWorldLandTester();
    const totalSamples = 64000;
    const targetPositions: number[] = [];
    const startPositions: number[] = [];
    const dotDelays: number[] = [];
    const landColors: number[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < totalSamples; i++) {
      const y = 1 - (i / (totalSamples - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const theta = goldenAngle * i;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;

      const lat = Math.asin(y) * (180 / Math.PI);
      const lon = Math.atan2(x, z) * (180 / Math.PI);

      if (isLand(lat, lon)) {
        const tx = x * radius;
        const ty = y * radius;
        const tz = z * radius;
        targetPositions.push(tx, ty, tz);

        // Scatter outward into a wide 3D particle cloud for the intro assembly animation
        const spread = 2.6 + Math.random() * 2.8;
        startPositions.push(
          tx * spread + (Math.random() - 0.5) * 3.4,
          ty * spread + (Math.random() - 0.5) * 2.4,
          tz * spread + (Math.random() - 0.5) * 2.4
        );
        dotDelays.push(Math.random() * 0.35);
        landColors.push(0.88, 0.87, 0.93);
      }
    }

    const targetPosArr = new Float32Array(targetPositions);
    const startPosArr = new Float32Array(startPositions);
    const initialPosArr = reduced ? new Float32Array(targetPositions) : new Float32Array(startPositions);
    const baseColorArr = new Float32Array(landColors);

    const pointsGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.Float32BufferAttribute(initialPosArr, 3);
    pointsGeo.setAttribute('position', posAttr);
    const colorAttr = new THREE.Float32BufferAttribute(landColors, 3);
    pointsGeo.setAttribute('color', colorAttr);
    const pointsMat = new THREE.PointsMaterial({
      size: 0.0115,
      vertexColors: true,
      transparent: true,
      opacity: reduced ? 0.78 : 0.15,
      depthWrite: false,
    });
    globeGroup.add(new THREE.Points(pointsGeo, pointsMat));

    // Outer fresnel-like rim rings (fade in as the dots assemble into the sphere)
    const ringGeo = new THREE.RingGeometry(radius * 1.02, radius * 1.032, 128);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff6a13,
      transparent: true,
      opacity: reduced ? 0.3 : 0,
      side: THREE.DoubleSide,
    });
    scene.add(new THREE.Mesh(ringGeo, ringMat));

    const outerGlowGeo = new THREE.RingGeometry(radius * 1.032, radius * 1.06, 128);
    const outerGlowMat = new THREE.MeshBasicMaterial({
      color: 0xf1eff7,
      transparent: true,
      opacity: reduced ? 0.08 : 0,
      side: THREE.DoubleSide,
    });
    scene.add(new THREE.Mesh(outerGlowGeo, outerGlowMat));

    // Sparse star dust
    const starPositions: number[] = [];
    for (let i = 0; i < 240; i++) {
      starPositions.push(
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 6 - 1.5
      );
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    scene.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ color: 0x8f8da3, size: 0.016, transparent: true, opacity: 0.45 })
      )
    );

    // Hub pins + curved 3D arcs + animated moving pulse packets
    const hqPos = latLonToVec3(HUBS[0].lat, HUBS[0].lon, radius);
    const hubPinMeshes: Array<{ name: string; pos: THREE.Vector3; mesh: THREE.Mesh }> = [];
    const arcPackets: Array<{ curve: THREE.QuadraticBezierCurve3; mesh: THREE.Mesh; offset: number }> = [];

    HUBS.forEach((hub, idx) => {
      const pos = latLonToVec3(hub.lat, hub.lon, radius * 1.006);
      const pinGeo = new THREE.SphereGeometry(idx === 0 ? 0.032 : 0.022, 12, 12);
      const pinMat = new THREE.MeshBasicMaterial({
        color: idx === 0 ? 0xff6a13 : 0xf1eff7,
      });
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.position.copy(pos);
      globeGroup.add(pin);
      hubPinMeshes.push({ name: hub.name, pos, mesh: pin });

      if (idx > 0) {
        const mid = pos.clone().add(hqPos).multiplyScalar(0.5).normalize().multiplyScalar(radius * 1.32);
        const curve = new THREE.QuadraticBezierCurve3(hqPos, mid, pos);
        const arcGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(48));
        const arcMat = new THREE.LineBasicMaterial({
          color: 0xff6a13,
          transparent: true,
          opacity: 0.45,
        });
        globeGroup.add(new THREE.Line(arcGeo, arcMat));

        const packet = new THREE.Mesh(
          new THREE.SphereGeometry(0.022, 10, 10),
          new THREE.MeshBasicMaterial({ color: 0xffb380 })
        );
        globeGroup.add(packet);
        arcPackets.push({ curve, mesh: packet, offset: idx * 0.19 });
      }
    });

    // Secondary cross-hub routes for richer global network feel
    const secondaryRoutes: Array<[number, number, number]> = [
      [2, 3, 0.35], // London <-> New York
      [4, 5, 0.6],  // Singapore <-> Tokyo
      [4, 1, 0.8],  // Singapore <-> Sydney
    ];
    secondaryRoutes.forEach(([aIdx, bIdx, offset]) => {
      const aPos = latLonToVec3(HUBS[aIdx].lat, HUBS[aIdx].lon, radius * 1.006);
      const bPos = latLonToVec3(HUBS[bIdx].lat, HUBS[bIdx].lon, radius * 1.006);
      const mid = aPos.clone().add(bPos).multiplyScalar(0.5).normalize().multiplyScalar(radius * 1.24);
      const curve = new THREE.QuadraticBezierCurve3(aPos, mid, bPos);
      const arcGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(40));
      const arcMat = new THREE.LineBasicMaterial({
        color: 0xf1eff7,
        transparent: true,
        opacity: 0.2,
      });
      globeGroup.add(new THREE.Line(arcGeo, arcMat));

      const packet = new THREE.Mesh(
        new THREE.SphereGeometry(0.016, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xff6a13 })
      );
      globeGroup.add(packet);
      arcPackets.push({ curve, mesh: packet, offset });
    });

    // Subtle cursor-proximity ring on the globe surface
    const cursorRingGeo = new THREE.RingGeometry(0.05, 0.068, 32);
    const cursorRingMat = new THREE.MeshBasicMaterial({
      color: 0xff6a13,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const cursorRing = new THREE.Mesh(cursorRingGeo, cursorRingMat);
    globeGroup.add(cursorRing);

    // Orient toward India initially (Delhi ~77.2°E -> -1.35 rad around Y)
    globeGroup.rotation.y = -1.35;
    globeGroup.rotation.x = 0.28;

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2(-99, -99);
    const hoverLocalPoint = new THREE.Vector3();
    let hasSurfaceHover = false;
    let targetFocusRotY: number | null = null;
    let targetFocusRotX: number | null = null;

    let dragging = false;
    let didDrag = false;
    let prevX = 0;
    let prevY = 0;
    let velX = 0;
    let velY = 0;
    let cursorNormX = 0;
    let cursorNormY = 0;
    let pointerScreenX = -999;
    let pointerScreenY = -999;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      didDrag = false;
      targetFocusRotY = null;
      targetFocusRotX = null;
      prevX = e.clientX;
      prevY = e.clientY;
      dom.style.cursor = 'grabbing';
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      pointerScreenX = e.clientX - rect.left;
      pointerScreenY = e.clientY - rect.top;
      cursorNormX = (pointerScreenX / (rect.width || 1)) * 2 - 1;
      cursorNormY = (pointerScreenY / (rect.height || 1)) * 2 - 1;
      pointerNDC.set(cursorNormX, -cursorNormY);

      if (!dragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) didDrag = true;
      velX = dx * 0.0075;
      velY = dy * 0.006;
      globeGroup.rotation.y += velX;
      globeGroup.rotation.x = Math.max(-0.95, Math.min(0.95, globeGroup.rotation.x + velY));
      prevX = e.clientX;
      prevY = e.clientY;
    };

    const onPointerUp = () => {
      if (dragging && !didDrag && hoveredHubRef) {
        // Smoothly rotate clicked hub to face the camera
        const targetY = -Math.atan2(hoveredHubRef.pos.x, hoveredHubRef.pos.z);
        const targetX = Math.asin(Math.max(-0.85, Math.min(0.85, hoveredHubRef.pos.y / radius)));
        targetFocusRotY = targetY;
        targetFocusRotX = targetX;
      }
      dragging = false;
      dom.style.cursor = 'grab';
    };

    const onScrollNudge = () => {
      globeGroup.rotation.y += 0.0025;
    };

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('scroll', onScrollNudge, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const worldVec = new THREE.Vector3();
    let hoveredHubRef: (typeof hubPinMeshes)[number] | null = null;
    let raf = 0;
    let t = 0;
    let lastHubLabel = 'DELHI · IND · HQ';
    const assembleDurationMs = 1750;
    const assembleStart = performance.now();
    let assembled = reduced;

    const animate = () => {
      t += 0.005;

      // Intro animation: scattered dots fly in and assemble onto the sphere
      if (!assembled) {
        const elapsed = performance.now() - assembleStart;
        const rawProgress = Math.min(1, elapsed / assembleDurationMs);
        const posArr = posAttr.array as Float32Array;
        const dotCount = dotDelays.length;

        for (let d = 0; d < dotCount; d++) {
          const delay = dotDelays[d];
          const localP = Math.max(0, Math.min(1, (rawProgress - delay) / (1 - delay)));
          const eased = 1 - Math.pow(1 - localP, 3);
          const idx3 = d * 3;
          posArr[idx3] = startPosArr[idx3] + (targetPosArr[idx3] - startPosArr[idx3]) * eased;
          posArr[idx3 + 1] = startPosArr[idx3 + 1] + (targetPosArr[idx3 + 1] - startPosArr[idx3 + 1]) * eased;
          posArr[idx3 + 2] = startPosArr[idx3 + 2] + (targetPosArr[idx3 + 2] - startPosArr[idx3 + 2]) * eased;
        }
        posAttr.needsUpdate = true;

        const revealEase = 1 - Math.pow(1 - rawProgress, 2);
        pointsMat.opacity = 0.15 + 0.63 * revealEase;
        ringMat.opacity = 0.3 * Math.max(0, (rawProgress - 0.55) / 0.45);
        outerGlowMat.opacity = 0.08 * Math.max(0, (rawProgress - 0.55) / 0.45);

        if (rawProgress >= 1) {
          posArr.set(targetPosArr);
          posAttr.needsUpdate = true;
          pointsMat.opacity = 0.78;
          ringMat.opacity = 0.3;
          outerGlowMat.opacity = 0.08;
          assembled = true;
        }
      }

      if (!dragging) {
        if (targetFocusRotY !== null && targetFocusRotX !== null) {
          const dy = targetFocusRotY - globeGroup.rotation.y;
          const dx = targetFocusRotX - globeGroup.rotation.x;
          globeGroup.rotation.y += dy * 0.08;
          globeGroup.rotation.x += dx * 0.08;
          if (Math.abs(dy) < 0.005 && Math.abs(dx) < 0.005) {
            targetFocusRotY = null;
            targetFocusRotX = null;
          }
        } else {
          // Smooth spin inertia after drag release
          velX *= 0.94;
          velY *= 0.94;
          globeGroup.rotation.y += (reduced ? 0 : MOTION.globeAutoRotateSpeed) + velX;
          const targetTilt = 0.26 + cursorNormY * 0.18;
          globeGroup.rotation.x += (targetTilt - globeGroup.rotation.x) * 0.035 + velY;
          camera.position.x += (cursorNormX * 0.32 - camera.position.x) * 0.045;
        }
      }

      // Raycast cursor onto globe surface for live dot-matrix highlight + cursor ring
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObject(coreMesh, false);
      if (hits.length > 0 && !reduced) {
        hasSurfaceHover = true;
        hoverLocalPoint.copy(hits[0].point);
        globeGroup.worldToLocal(hoverLocalPoint);
        cursorRing.position.copy(hoverLocalPoint).normalize().multiplyScalar(radius * 1.014);
        cursorRing.lookAt(hoverLocalPoint.clone().multiplyScalar(2));
        cursorRingMat.opacity += (0.7 - cursorRingMat.opacity) * 0.18;
        const pulse = 1 + Math.sin(t * 8) * 0.14;
        cursorRing.scale.setScalar(pulse);
      } else {
        hasSurfaceHover = false;
        cursorRingMat.opacity += (0 - cursorRingMat.opacity) * 0.14;
      }

      // Update vertex colors near cursor hover point for subtle interactive ripple
      const colorsArr = colorAttr.array as Float32Array;
      const posArr = pointsGeo.getAttribute('position').array as Float32Array;
      if (hasSurfaceHover) {
        const hx = hoverLocalPoint.x;
        const hy = hoverLocalPoint.y;
        const hz = hoverLocalPoint.z;
        const influenceRadiusSq = 0.42 * 0.42;
        for (let i = 0, c = 0; i < posArr.length; i += 3, c += 3) {
          const dx = posArr[i] - hx;
          const dy = posArr[i + 1] - hy;
          const dz = posArr[i + 2] - hz;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < influenceRadiusSq) {
            const k = 1 - dSq / influenceRadiusSq;
            colorsArr[c] = baseColorArr[c] + (1.0 - baseColorArr[c]) * k;
            colorsArr[c + 1] = baseColorArr[c + 1] + (0.58 - baseColorArr[c + 1]) * k * 0.65;
            colorsArr[c + 2] = baseColorArr[c + 2] + (0.22 - baseColorArr[c + 2]) * k * 0.5;
          } else {
            colorsArr[c] = baseColorArr[c];
            colorsArr[c + 1] = baseColorArr[c + 1];
            colorsArr[c + 2] = baseColorArr[c + 2];
          }
        }
        colorAttr.needsUpdate = true;
      } else if (colorsArr[0] !== baseColorArr[0]) {
        colorsArr.set(baseColorArr);
        colorAttr.needsUpdate = true;
      }

      // Move arc light packets
      arcPackets.forEach((p) => {
        const u = (t + p.offset) % 1;
        p.curve.getPoint(u, p.mesh.position);
      });

      // Find hovered or HQ hub pin for floating tooltip & pin scale
      const cw = container.clientWidth || window.innerWidth;
      const ch = container.clientHeight || window.innerHeight;
      let bestHub = hubPinMeshes[0];
      let bestDist = Infinity;
      let bestScreenX = 0;
      let bestScreenY = 0;
      let bestVisible = false;
      hoveredHubRef = null;

      hubPinMeshes.forEach((h, idx) => {
        worldVec.copy(h.pos).applyMatrix4(globeGroup.matrixWorld);
        const isFront = worldVec.z > 0.15;
        worldVec.project(camera);
        const sx = (worldVec.x * 0.5 + 0.5) * cw;
        const sy = (-worldVec.y * 0.5 + 0.5) * ch;
        const dist = Math.hypot(sx - pointerScreenX, sy - pointerScreenY);

        const isHovered = isFront && dist < 75;
        const targetScale = isHovered ? 1.65 : 1;
        h.mesh.scale.setScalar(h.mesh.scale.x + (targetScale - h.mesh.scale.x) * 0.18);

        if (isFront && dist < 95 && dist < bestDist) {
          bestDist = dist;
          bestHub = h;
          hoveredHubRef = h;
          bestScreenX = sx;
          bestScreenY = sy;
          bestVisible = true;
        } else if (idx === 0 && bestDist === Infinity && isFront) {
          bestScreenX = sx;
          bestScreenY = sy;
          bestVisible = true;
        }
      });

      if (bestHub.name !== lastHubLabel) {
        lastHubLabel = bestHub.name;
        setActiveHub(bestHub.name);
      }

      if (tipRef.current) {
        if (bestVisible) {
          tipRef.current.style.opacity = '1';
          tipRef.current.style.transform = `translate3d(${bestScreenX + 14}px, ${bestScreenY - 34}px, 0)`;
        } else {
          tipRef.current.style.opacity = '0';
        }
      }

      renderer.render(scene, camera);
      if (!reduced) {
        raf = requestAnimationFrame(animate);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('scroll', onScrollNudge);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
    };
  }, []);

  if (fallback) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-40">
        <svg viewBox="0 0 320 320" className="w-[380px] h-[380px]">
          <circle cx="160" cy="160" r="130" fill="none" stroke="#ff6a13" strokeOpacity="0.45" strokeDasharray="3 6" />
          <circle cx="160" cy="160" r="105" fill="none" stroke="#f1eff7" strokeOpacity="0.25" strokeDasharray="2 7" />
        </svg>
      </div>
    );
  }

  return (
    <div ref={mountRef} className="absolute inset-0 z-0" aria-hidden="true">
      <div
        ref={tipRef}
        className="pointer-events-none absolute left-0 top-0 z-10 inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#111018]/85 px-3 py-1 text-[10px] tracking-[0.16em] uppercase text-[#f1eff7] backdrop-blur-md transition-opacity duration-200"
        style={{ opacity: 0 }}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
        <span>ONLINE &middot; {activeHub}</span>
      </div>
    </div>
  );
};
