/**
 * Accurate equirectangular world landmass mask powered by Natural Earth 50m coastlines (world-atlas).
 * Renders real-world continent & island polygons onto an offscreen canvas for O(1) lookup.
 */

import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import landAtlas from 'world-atlas/land-50m.json';

type LonLat = [number, number];

function unwrapRing(ring: LonLat[]): { points: LonLat[]; minLon: number; maxLon: number } {
  if (ring.length === 0) return { points: [], minLon: 0, maxLon: 0 };

  const points: LonLat[] = [];
  let prevLon = ring[0][0];
  let minLon = prevLon;
  let maxLon = prevLon;

  for (let i = 0; i < ring.length; i++) {
    let lon = ring[i][0];
    const lat = ring[i][1];
    while (lon - prevLon > 180) lon -= 360;
    while (lon - prevLon < -180) lon += 360;
    prevLon = lon;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    points.push([lon, lat]);
  }

  return { points, minLon, maxLon };
}

function drawRing(
  ctx: CanvasRenderingContext2D,
  points: LonLat[],
  lonOffset: number,
  width: number,
  height: number
): void {
  if (points.length < 3) return;
  for (let i = 0; i < points.length; i++) {
    const x = ((points[i][0] + lonOffset + 180) / 360) * width;
    const y = ((90 - points[i][1]) / 180) * height;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Builds an offscreen 1440x720 equirectangular land mask from Natural Earth 50m data
 * and returns an O(1) lookup function.
 */
export function createWorldLandTester(): (lat: number, lon: number) => boolean {
  if (typeof document === 'undefined') {
    return () => false;
  }

  const width = 1440;
  const height = 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => false;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#ffffff';

  const topology = landAtlas as unknown as Topology<{
    land: GeometryCollection;
  }>;
  const geo = feature(topology, topology.objects.land);

  const polygons: LonLat[][][] = [];
  for (const feat of geo.features) {
    if (!feat.geometry) continue;
    if (feat.geometry.type === 'Polygon') {
      polygons.push(feat.geometry.coordinates as LonLat[][]);
    } else if (feat.geometry.type === 'MultiPolygon') {
      for (const poly of feat.geometry.coordinates) {
        polygons.push(poly as LonLat[][]);
      }
    }
  }

  for (const poly of polygons) {
    if (poly.length === 0) continue;

    // Handle Antarctica's circumpolar outer ring (-180..+180) separately so it fills down to -90
    const firstRing = poly[0];
    if (firstRing.length >= 3) {
      let rawMin = Infinity;
      let rawMax = -Infinity;
      for (const [lon] of firstRing) {
        if (lon < rawMin) rawMin = lon;
        if (lon > rawMax) rawMax = lon;
      }
      if (rawMax - rawMin > 300 && firstRing[0][1] < -60) {
        const coast: LonLat[] = firstRing.slice(0, -1).map(([lon, lat]) => [lon, lat]);
        coast.push([180, -90], [-180, -90]);
        ctx.beginPath();
        drawRing(ctx, coast, 0, width, height);
        ctx.fill();
        continue;
      }
    }

    ctx.beginPath();
    for (const ring of poly) {
      const { points, minLon, maxLon } = unwrapRing(ring);
      if (points.length < 3) continue;
      drawRing(ctx, points, 0, width, height);
      if (minLon < -180) drawRing(ctx, points, 360, width, height);
      if (maxLon > 180) drawRing(ctx, points, -360, width, height);
    }
    ctx.fill('evenodd');
  }

  const data = ctx.getImageData(0, 0, width, height).data;

  return (lat: number, lon: number): boolean => {
    const wrappedLon = ((((lon + 180) % 360) + 360) % 360) - 180;
    const x = Math.max(0, Math.min(width - 1, Math.floor(((wrappedLon + 180) / 360) * width)));
    const y = Math.max(0, Math.min(height - 1, Math.floor(((90 - lat) / 180) * height)));
    return data[(y * width + x) * 4] > 128;
  };
}
