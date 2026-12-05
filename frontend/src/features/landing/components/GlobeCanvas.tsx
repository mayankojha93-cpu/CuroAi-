import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { MOTION } from '../motion/config';

/**
 * Interactive 3D Three.js Voice AI Acoustic Sphere.
 * Renders a particle sphere displaced by real-time multi-harmonic speech waves
 * with concentric frequency rings and drag-to-rotate + hover amplitude boost.
 */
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
    camera.position.z = 4.3;

    const voiceGroup = new THREE.Group();
    scene.add(voiceGroup);

    // Fibonacci sphere particle core with harmonic voice displacement
    const count = 4600;
    const baseDirs = new Float32Array(count * 3);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const radius = 1.38;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    const cWhite = new THREE.Color(0xf0eef5);
    const cPink = new THREE.Color(0xe10072);
    const cCyan = new THREE.Color(0x00c2f0);

    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const theta = goldenAngle * i;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;

      baseDirs[i * 3] = x;
      baseDirs[i * 3 + 1] = y;
      baseDirs[i * 3 + 2] = z;

      positions[i * 3] = x * radius;
      positions[i * 3 + 1] = y * radius;
      positions[i * 3 + 2] = z * radius;

      const mix = (y + 1) * 0.5;
      const col = mix > 0.72 ? cPink : mix < 0.22 ? cCyan : cWhite;
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    const pointsGeo = new THREE.BufferGeometry();
    pointsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pointsGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const pointsMat = new THREE.PointsMaterial({
      size: 0.023,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
    });
    const voiceCore = new THREE.Points(pointsGeo, pointsMat);
    voiceGroup.add(voiceCore);

    // 3 Concentric Acoustic Frequency Rings
    const ringConfigs = [
      { r: radius * 1.16, color: 0xe10072, opacity: 0.42, rx: 1.15, ry: 0.35 },
      { r: radius * 1.28, color: 0x00c2f0, opacity: 0.24, rx: -0.9, ry: 0.65 },
      { r: radius * 1.4, color: 0xf0eef5, opacity: 0.16, rx: 0.45, ry: -0.95 },
    ];

    const rings: THREE.Line[] = [];
    ringConfigs.forEach((cfg) => {
      const segs = 128;
      const ringPts: THREE.Vector3[] = [];
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        ringPts.push(new THREE.Vector3(Math.cos(a) * cfg.r, Math.sin(a) * cfg.r, 0));
      }
      const rGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
      const rMat = new THREE.LineBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: cfg.opacity,
      });
      const ring = new THREE.Line(rGeo, rMat);
      ring.rotation.x = cfg.rx;
      ring.rotation.y = cfg.ry;
      voiceGroup.add(ring);
      rings.push(ring);
    });

    // Sparse ambient dust
    const dustPositions: number[] = [];
    for (let i = 0; i < 200; i++) {
      dustPositions.push(
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 5 - 1.5
      );
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(dustPositions, 3));
    scene.add(
      new THREE.Points(
        dustGeo,
        new THREE.PointsMaterial({ color: 0x8a8a8a, size: 0.016, transparent: true, opacity: 0.4 })
      )
    );

    let dragging = false;
    let hovering = false;
    let prevX = 0;
    let prevY = 0;
    let velX = 0;
    let velY = 0;
    let boost = 1;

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
      voiceGroup.rotation.y += velX;
      voiceGroup.rotation.x = Math.max(-0.85, Math.min(0.85, voiceGroup.rotation.x + velY));
      prevX = e.clientX;
      prevY = e.clientY;
    };

    const onPointerUp = () => {
      dragging = false;
    };

    const onEnter = () => {
      hovering = true;
    };

    const onLeave = () => {
      hovering = false;
    };

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerenter', onEnter);
    dom.addEventListener('pointerleave', onLeave);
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
    let t = 0;
    const animate = () => {
      if (!reduced) {
        t += 0.028;
        const targetBoost = hovering || dragging ? 1.85 : 1.0;
        boost += (targetBoost - boost) * 0.08;

        const posAttr = pointsGeo.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        for (let i = 0; i < count; i++) {
          const bx = baseDirs[i * 3];
          const by = baseDirs[i * 3 + 1];
          const bz = baseDirs[i * 3 + 2];

          const wave =
            Math.sin(by * 6.0 + t * 2.1) * Math.cos(bx * 5.0 - t * 1.4) * 0.075 * boost +
            Math.sin(bz * 8.0 - t * 2.8) * 0.035 * boost;
          const r = radius + wave;

          arr[i * 3] = bx * r;
          arr[i * 3 + 1] = by * r;
          arr[i * 3 + 2] = bz * r;
        }
        posAttr.needsUpdate = true;

        rings.forEach((ring, idx) => {
          ring.rotation.z += 0.0025 * (idx % 2 === 0 ? 1 : -1) * boost;
          const s = 1 + Math.sin(t * 1.6 + idx) * 0.03 * boost;
          ring.scale.set(s, s, s);
        });
      }

      if (!dragging) {
        velX *= 1 - MOTION.globeReturnLerp;
        velY *= 1 - MOTION.globeReturnLerp;
        voiceGroup.rotation.y += (reduced ? 0 : MOTION.globeAutoRotateSpeed * 1.4) + velX;
        voiceGroup.rotation.x += velY;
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
      dom.removeEventListener('pointerenter', onEnter);
      dom.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
    };
  }, []);

  if (fallback) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-45">
        <svg viewBox="0 0 320 320" className="w-[380px] h-[380px]">
          <circle cx="160" cy="160" r="135" fill="none" stroke="#E10072" strokeOpacity="0.45" strokeDasharray="3 6" />
          <circle cx="160" cy="160" r="105" fill="none" stroke="#00C2F0" strokeOpacity="0.3" strokeDasharray="2 6" />
          <circle cx="160" cy="160" r="75" fill="none" stroke="#F0EEF5" strokeOpacity="0.25" />
        </svg>
      </div>
    );
  }

  return <div ref={mountRef} className="absolute inset-0 z-0" aria-hidden="true" />;
};
