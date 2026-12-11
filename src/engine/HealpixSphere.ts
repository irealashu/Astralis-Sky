/**
 * Native WebGL2 / Three.js HEALPix Order-0 (12-face) Spherical Mesh Builder.
 *
 * Directly renders IVOA HiPS Norder0 tile sets (Npix0.webp .. Npix11.webp)
 * as a 12-material multi-group BufferGeometry with zero polar pinching and
 * zero equirectangular re-projection artifacts.
 *
 * Coordinate frames:
 *  - 'equatorial': Matches Astralis-Sky J2000 equatorial basis:
 *      x = cos(dec)*cos(ra), y = sin(dec), z = -cos(dec)*sin(ra)
 *  - 'horizontal': Matches Astralis-Sky observer horizontal basis (+Y zenith, -Z north, +X east):
 *      For Stellarium 'observed' landscapes where phi = azimuth, theta = zenith angle.
 *  - 'planet': Standard Three.js sphere (+Y north pole, right-handed).
 */
import * as THREE from 'three';

const JRLL = [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4];
const JPLL = [1, 3, 5, 7, 0, 2, 4, 6, 1, 3, 5, 7];

export type HealpixFrame = 'equatorial' | 'horizontal' | 'planet';

/**
 * Evaluate exact continuous HEALPix Order-0 spherical coordinates (theta, phi)
 * for base face 0..11 and local diamond coordinates (ix, iy) in [0, 1] x [0, 1].
 *  - (0, 0) = south corner, (1, 1) = north corner
 *  - phi in [0, 2*pi), z = cos(theta) in [-1, 1]
 */
function healpixFaceToSpherical(face: number, ix: number, iy: number): { z: number; sinTheta: number; phi: number } {
  const jr = JRLL[face] - ix - iy;
  let z: number;
  let phi: number;

  if (jr < 1.0) {
    // North polar cap
    z = 1.0 - (jr * jr) / 3.0;
    const dphi = jr > 1e-6 ? (ix - iy) / jr : 0.0;
    phi = (Math.PI * 0.25) * (JPLL[face] + dphi);
  } else if (jr > 3.0) {
    // South polar cap
    const s = 4.0 - jr;
    z = -(1.0 - (s * s) / 3.0);
    const dphi = s > 1e-6 ? (ix - iy) / s : 0.0;
    phi = (Math.PI * 0.25) * (JPLL[face] + dphi);
  } else {
    // Equatorial belt
    z = (2.0 - jr) * (2.0 / 3.0);
    phi = (Math.PI * 0.25) * (JPLL[face] + ix - iy);
  }

  const sinTheta = Math.sqrt(Math.max(0.0, 1.0 - z * z));
  return { z, sinTheta, phi };
}

/**
 * Convert spherical (z = sin(lat), sinTheta = cos(lat), phi = lon) into Three.js XYZ.
 */
function sphericalToXYZ(
  z: number,
  sinTheta: number,
  phi: number,
  frame: HealpixFrame,
  radius: number,
  out: [number, number, number]
): void {
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  if (frame === 'equatorial') {
    // Astralis-Sky equatorial: +X = RA 0h, +Y = NCP, -Z = RA 6h (matches eqDistToCartesian)
    out[0] = radius * sinTheta * cosPhi;
    out[1] = radius * z;
    out[2] = -radius * sinTheta * sinPhi;
  } else if (frame === 'horizontal') {
    // Stellarium observed landscape: phi=0 is North (-Z), increasing East (+X) or West (-X)
    // In Three.js horizontal: -Z = North, +X = East, +Y = Zenith
    out[0] = -radius * sinTheta * sinPhi;
    out[1] = radius * z;
    out[2] = -radius * sinTheta * cosPhi;
  } else {
    // Standard outward-facing planet sphere (+Y north pole, right-handed)
    out[0] = radius * sinTheta * cosPhi;
    out[1] = radius * z;
    out[2] = -radius * sinTheta * sinPhi;
  }
}

export interface HealpixGeometryOptions {
  radius: number;
  subdivisions?: number; // per face edge (e.g. 16 -> 16x16 quads per face = 6144 tris total)
  frame: HealpixFrame;
  inward?: boolean; // true for sky/landscape domes viewed from inside; false for planets
  faces?: number[]; // optional subset of faces 0..11
}

/**
 * Build a 12-group BufferGeometry where group `g` corresponds to `faces[g]` (default 0..11).
 */
export function createHealpixSphereGeometry(opts: HealpixGeometryOptions): THREE.BufferGeometry {
  const segs = opts.subdivisions ?? 16;
  const faces = opts.faces ?? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const inward = opts.inward ?? false;
  const radius = opts.radius;

  const vertsPerFace = (segs + 1) * (segs + 1);
  const trisPerFace = segs * segs * 2;
  const totalVerts = faces.length * vertsPerFace;
  const totalIndices = faces.length * trisPerFace * 3;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  const geo = new THREE.BufferGeometry();
  const pt: [number, number, number] = [0, 0, 0];

  let vOffset = 0;
  let iOffset = 0;

  for (let fi = 0; fi < faces.length; fi++) {
    const face = faces[fi];
    const baseVertex = vOffset;
    const groupStart = iOffset;

    for (let j = 0; j <= segs; j++) {
      const v = j / segs; // 0..1
      for (let i = 0; i <= segs; i++) {
        const u = i / segs; // 0..1

        // IVOA HiPS / Stellarium tile UV mapping (with Three.js flipY = true):
        // Top-left of tile image (u=0, v=1) = south corner (ix=0, iy=0);
        // Bottom-right of tile image (u=1, v=0) = north corner (ix=1, iy=1);
        // Right-handed tile chirality (ix = 1 - v, iy = u) ensures seamless borders across all 12 faces.
        const ix = 1.0 - v;
        const iy = u;

        const { z, sinTheta, phi } = healpixFaceToSpherical(face, ix, iy);
        sphericalToXYZ(z, sinTheta, phi, opts.frame, radius, pt);

        const p3 = vOffset * 3;
        positions[p3] = pt[0];
        positions[p3 + 1] = pt[1];
        positions[p3 + 2] = pt[2];

        const invR = (inward ? -1 : 1) / radius;
        normals[p3] = pt[0] * invR;
        normals[p3 + 1] = pt[1] * invR;
        normals[p3 + 2] = pt[2] * invR;

        const p2 = vOffset * 2;
        uvs[p2] = u;
        uvs[p2 + 1] = v;

        vOffset++;
      }
    }

    const row = segs + 1;
    for (let j = 0; j < segs; j++) {
      for (let i = 0; i < segs; i++) {
        const a = baseVertex + j * row + i;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;

        if (inward) {
          indices[iOffset++] = a;
          indices[iOffset++] = c;
          indices[iOffset++] = b;

          indices[iOffset++] = b;
          indices[iOffset++] = c;
          indices[iOffset++] = d;
        } else {
          indices[iOffset++] = a;
          indices[iOffset++] = b;
          indices[iOffset++] = c;

          indices[iOffset++] = b;
          indices[iOffset++] = d;
          indices[iOffset++] = c;
        }
      }
    }

    geo.addGroup(groupStart, trisPerFace * 3, fi);
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  return geo;
}

const sharedLoader = new THREE.TextureLoader();

/**
 * Load 12 HEALPix Norder0 tile textures (`Npix0.webp`..`Npix11.webp`) from a base directory.
 * Missing tiles (e.g. transparent upper sky tiles in ocean landscape) gracefully remain null.
 */
export function loadHealpixTileTextures(
  baseUrl: string,
  options?: {
    srgb?: boolean;
    onTileLoaded?: (face: number, tex: THREE.Texture) => void;
    onTileMissing?: (face: number) => void;
  }
): Array<THREE.Texture | null> {
  const srgb = options?.srgb ?? true;
  const textures: Array<THREE.Texture | null> = new Array(12).fill(null);

  for (let face = 0; face < 12; face++) {
    const url = `${baseUrl}/Npix${face}.webp`;
    const tex = sharedLoader.load(
      url,
      (loaded) => {
        loaded.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        loaded.wrapS = THREE.ClampToEdgeWrapping;
        loaded.wrapT = THREE.ClampToEdgeWrapping;
        loaded.minFilter = THREE.LinearMipmapLinearFilter;
        loaded.magFilter = THREE.LinearFilter;
        loaded.generateMipmaps = true;
        loaded.needsUpdate = true;
        options?.onTileLoaded?.(face, loaded);
      },
      undefined,
      () => {
        textures[face] = null;
        options?.onTileMissing?.(face);
      }
    );
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    textures[face] = tex;
  }

  return textures;
}
