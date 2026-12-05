import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { MOTION } from '../motion/config';

export const ClosingStatement: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [colorIdx, setColorIdx] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      setColorIdx((prev) => (prev + 1) % MOTION.cycleColors.length);
    }, MOTION.cycleIntervalMs);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return;
    }

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || 420;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);
    camera.position.z = 3.8;

    const count = 950;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 1.1 + Math.random() * 0.55;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta) * 1.45;
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.85;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xf0eef5,
      size: 0.02,
      transparent: true,
      opacity: 0.45,
    });
    const cloud = new THREE.Points(geo, mat);
    scene.add(cloud);

    let mx = 0;
    let my = 0;
    const onMove = (e: MouseEvent) => {
      mx = (e.clientX / window.innerWidth - 0.5) * 0.35;
      my = (e.clientY / window.innerHeight - 0.5) * 0.25;
    };
    window.addEventListener('mousemove', onMove);

    let raf = 0;
    const tick = () => {
      cloud.rotation.y += 0.0014;
      cloud.rotation.x += (my - cloud.rotation.x) * 0.03;
      cloud.rotation.z += (mx - cloud.rotation.z) * 0.03;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', onMove);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <section className="relative py-36 px-6 bg-[#161616] text-[#F0EEF5] overflow-hidden text-center">
      <div ref={mountRef} className="absolute inset-0 pointer-events-none opacity-65" aria-hidden="true" />
      <div className="relative z-10 mx-auto max-w-4xl">
        <span className="we-eyebrow">[ THE CURE ]</span>
        <h2 className="mt-6 font-extrabold tracking-[-0.03em] leading-[1.0] text-[clamp(2.6rem,6vw,5.4rem)]">
          Your pilots deserve
          <br />
          to go{' '}
          <span
            className="transition-colors duration-700"
            style={{ color: MOTION.cycleColors[colorIdx] }}
          >
            live
          </span>
          <span className="we-accent-dot">.</span>
        </h2>
      </div>
    </section>
  );
};
