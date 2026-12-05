import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { MOTION } from '../motion/config';

/**
 * Procedural equirectangular continent mask (lat/lon in degrees).
 * Placeholder land-mask — can be swapped with an official equirectangular PNG land-mask texture in /public.
 */
function isLand(lat: number, lon: number): boolean {
  // North America
  if (lat > 15 && lat < 72 && lon > -168 && lon < -52) {
    if (lat < 30 && lon > -98 && lon < -82) return false;
    return true;
  }
  // South America
  if (lat > -56 && lat < 13 && lon > -82 && lon < -34) {
    if (lat < -20 && lon > -50) return false;
    return true;
  }
  // Europe
  if (lat > 36 && lat < 71 && lon > -10 && lon < 45) return true;
  // Africa
  if (lat > -35 && lat < 37 && lon > -18 && lon < 52) {
    if (lat > 18 && lon < -8) return false;
    return true;
  }
  // Asia + India
  if (lat > 6 && lat < 76 && lon >= 45 && lon < 150) {
    if (lat < 22 && lon > 108 && lon < 122) return false;
    return true;
  }
  // Southeast Asia / Indonesia
  if (lat > -10 && lat < 10 && lon > 95 && lon < 142) return Math.sin(lon * 0.4) > 0;
  // Australia
  if (lat > -44 && lat < -11 && lon > 113 && lon < 154) return true;
  return false;
}

export const GlobeCanvas: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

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
    camera.position.z = 4.2;

    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    // Fibonacci sphere continent dots
    const totalSamples = 6200;
    const landPositions: number[] = [];
    const radius = 1.45;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < totalSamples; i++) {
      const y = 1 - (i / (totalSamples - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const theta = goldenAngle * i;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;

      const lat = Math.asin(y) * (180 / Math.PI);
      const lon = Math.atan2(z, x) * (180 / Math.PI);

      if (isLand(lat, lon)) {
        landPositions.push(x * radius, y * radius, z * radius);
      }
    }

    const pointsGeo = new THREE.BufferGeometry();
    pointsGeo.setAttribute('position', new THREE.Float32BufferAttribute(landPositions, 3));
    const pointsMat = new THREE.PointsMaterial({
      color: 0xf0eef5,
      size: 0.022,
      transparent: true,
      opacity: 0.78,
    });
    const points = new THREE.Points(pointsGeo, pointsMat);
    globeGroup.add(points);

    // Faint fresnel-like rim ring
    const ringGeo = new THREE.RingGeometry(radius * 1.03, radius * 1.045, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe10072,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    scene.add(ring);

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
    const starMat = new THREE.PointsMaterial({
      color: 0x8a8a8a,
      size: 0.018,
      transparent: true,
      opacity: 0.45,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    // Animated connection arcs to Gurugram HQ (28.4595° N, 77.0266° E)
    const latLonToVec3 = (lat: number, lon: number, rad: number) => {
      const phi = (90 - lat) * (Math.PI / 180);
      const theta = (lon + 180) * (Math.PI / 180);
      return new THREE.Vector3(
        -rad * Math.sin(phi) * Math.cos(theta),
        rad * Math.cos(phi),
        rad * Math.sin(phi) * Math.sin(theta)
      );
    };

    const hq = latLonToVec3(28.45, 77.02, radius);
    const hubs = [
      [19.07, 72.87], // Mumbai
      [51.5, -0.12], // London
      [25.2, 55.27], // Dubai
      [1.35, 103.8], // Singapore
    ];

    hubs.forEach(([lat, lon]) => {
      const start = latLonToVec3(lat, lon, radius);
      const mid = start.clone().add(hq).multiplyScalar(0.5).normalize().multiplyScalar(radius * 1.28);
      const curve = new THREE.QuadraticBezierCurve3(start, mid, hq);
      const arcGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(36));
      const arcMat = new THREE.LineBasicMaterial({
        color: 0xe10072,
        transparent: true,
        opacity: 0.55,
      });
      globeGroup.add(new THREE.Line(arcGeo, arcMat));
    });

    // Initial orientation toward India
    globeGroup.rotation.y = -2.2;
    globeGroup.rotation.x = 0.25;

    let dragging = false;
    let prevX = 0;
    let prevY = 0;
    let velX = 0;
    let velY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      velX = dx * 0.005;
      velY = dy * 0.004;
      globeGroup.rotation.y += velX;
      globeGroup.rotation.x = Math.max(-0.8, Math.min(0.8, globeGroup.rotation.x + velY));
      prevX = e.clientX;
      prevY = e.clientY;
    };

    const onPointerUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let raf = 0;
    const animate = () => {
      if (!dragging) {
        velX *= 1 - MOTION.globeReturnLerp;
        velY *= 1 - MOTION.globeReturnLerp;
        globeGroup.rotation.y += (reduced ? 0 : MOTION.globeAutoRotateSpeed) + velX;
        globeGroup.rotation.x += velY;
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
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
    };
  }, []);

  if (fallback) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-40">
        <svg viewBox="0 0 320 320" className="w-[380px] h-[380px]">
          <circle cx="160" cy="160" r="130" fill="none" stroke="#E10072" strokeOpacity="0.4" strokeDasharray="3 6" />
          <circle cx="160" cy="160" r="105" fill="none" stroke="#F0EEF5" strokeOpacity="0.25" strokeDasharray="2 7" />
        </svg>
      </div>
    );
  }

  return <div ref={mountRef} className="absolute inset-0 z-0" aria-hidden="true" />;
};
