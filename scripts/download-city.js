#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_OUTPUT_DIR = path.resolve(process.cwd(), 'data');
const CITIES_FILE = path.resolve(process.cwd(), 'cities.json');
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildQuery(city) {
  return `
[out:json][timeout:25];
(
  way["highway"]["highway"!~"footway|path|cycleway|steps|track|bridleway|corridor|service|pedestrian|proposed|construction"](around:${city.radiusM},${city.lat},${city.lon});
);
out body;
>;
out skel qt;`;
}

async function loadCitiesConfig() {
  const raw = await fs.readFile(CITIES_FILE, 'utf8');
  const parsed = JSON.parse(raw);
  const defaultRadiusM = Number(parsed.defaultRadiusM);
  const cities = Array.isArray(parsed.cities) ? parsed.cities : null;

  if (!Number.isFinite(defaultRadiusM) || defaultRadiusM <= 0) {
    throw new Error('cities.json must include a positive numeric defaultRadiusM');
  }

  if (!cities || cities.length === 0) {
    throw new Error('cities.json must include a non-empty cities array');
  }

  return {
    defaultRadiusM,
    cities: cities.map((city, index) => normalizeCity(city, defaultRadiusM, index))
  };
}

function normalizeCity(city, defaultRadiusM, index) {
  if (!city || typeof city !== 'object') {
    throw new Error(`cities[${index}] must be an object`);
  }

  const name = String(city.name || '').trim();
  const country = String(city.country || '').trim();
  const lat = Number(city.lat);
  const lon = Number(city.lon);
  const radiusM = city.radiusM == null ? defaultRadiusM : Number(city.radiusM);
  const slug = city.slug ? slugify(city.slug) : slugify(name);

  if (!name) {
    throw new Error(`cities[${index}] is missing name`);
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error(`cities[${index}] (${name}) must include numeric lat and lon`);
  }

  if (!Number.isFinite(radiusM) || radiusM <= 0) {
    throw new Error(`cities[${index}] (${name}) must include a positive radiusM`);
  }

  if (!slug) {
    throw new Error(`cities[${index}] (${name}) produced an empty slug`);
  }

  return {
    name,
    country,
    lat,
    lon,
    radiusM,
    slug
  };
}

async function fetchRoads(city) {
  const query = buildQuery(city);
  const retryableStatus = new Set([429, 500, 502, 503, 504]);
  let lastError = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    const maxAttempts = endpoint.includes('overpass-api.de') ? 4 : 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30_000);

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: query,
          signal: controller.signal
        });

        clearTimeout(timeout);

        if (!response.ok) {
          const error = new Error(`HTTP ${response.status} from ${endpoint} (attempt ${attempt}/${maxAttempts})`);
          error.status = response.status;
          throw error;
        }

        const json = await response.json();
        return { json, endpoint };
      } catch (error) {
        lastError = error;
        const status = typeof error.status === 'number' ? error.status : null;
        const isAbort = error && (error.name === 'AbortError' || /abort/i.test(String(error)));
        const retryable = isAbort || status == null || retryableStatus.has(status);

        if (!retryable || attempt >= maxAttempts) {
          break;
        }

        const backoffMs = Math.min(4000, 450 * (2 ** (attempt - 1))) + Math.random() * 250;
        console.warn(`Retrying ${city.name} via ${endpoint} in ${Math.round(backoffMs)}ms...`);
        await sleep(backoffMs);
      }
    }
  }

  throw lastError || new Error('Overpass request failed');
}

function countWays(payload) {
  return (payload.elements || []).filter((element) => element.type === 'way').length;
}

function countNodes(payload) {
  return (payload.elements || []).filter((element) => element.type === 'node').length;
}

async function main() {
  const config = await loadCitiesConfig();
  await fs.mkdir(DEFAULT_OUTPUT_DIR, { recursive: true });

  let failures = 0;

  for (const city of config.cities) {
    const outputPath = path.join(DEFAULT_OUTPUT_DIR, `${city.slug}.overpass.json`);

    try {
      console.log(`Downloading ${city.name} (${city.lat}, ${city.lon}) with radius ${city.radiusM}m...`);

      const { json, endpoint } = await fetchRoads(city);
      const payload = {
        ...json,
        cityrace: {
          name: city.name,
          country: city.country,
          lat: city.lat,
          lon: city.lon,
          radiusM: city.radiusM,
          fetchedAt: new Date().toISOString(),
          source: endpoint
        }
      };

      await fs.writeFile(outputPath, JSON.stringify(payload, null, 2));
      console.log(`Saved ${countWays(payload)} ways and ${countNodes(payload)} nodes to ${outputPath}`);
    } catch (error) {
      failures += 1;
      console.error(`Failed to download ${city.name}: ${error.message || error}`);
    }
  }

  if (failures > 0) {
    throw new Error(`Completed with ${failures} failed download${failures === 1 ? '' : 's'}`);
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
