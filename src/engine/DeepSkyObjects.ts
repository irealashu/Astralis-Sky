/**
 * Procedural Deep Sky Object (110 Messier Catalog) Marker & Soft-Glow Sprite Renderer.
 * Uses distinct standard astronomical cartographic symbols (tilted ellipse for galaxies,
 * dashed circle + soft glow for nebulae, crossed circle for globular clusters, dotted ring for open clusters).
 */
import * as THREE from 'three';
import { eqDistToCartesian } from '../astronomy/coordinates';
import type { MessierDSO } from '../types/catalog';

type DsoGlyphKind = 'galaxy' | 'nebula' | 'globular' | 'open';

function classifyDso(type: string): DsoGlyphKind {
  const t = type.toLowerCase();
  if (t.includes('galaxy')) return 'galaxy';
  if (t.includes('globular')) return 'globular';
  if (t.includes('nebula') || t.includes('remnant') || t.includes('cloud')) return 'nebula';
  return 'open';
}

function createDsoTexture(kind: DsoGlyphKind): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const cx = 64;
  const cy = 64;

  if (kind === 'galaxy') {
    // Soft elongated golden-white galactic glow + crisp tilted ellipse marker
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.48);
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 44);
    grad.addColorStop(0, 'rgba(255, 244, 214, 0.72)');
    grad.addColorStop(0.35, 'rgba(220, 200, 170, 0.25)');
    grad.addColorStop(1, 'rgba(220, 200, 170, 0)');
    ctx.scale(1.0, 0.48);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (kind === 'nebula') {
    // Soft H-II rose/teal glow + dashed square/circle chart reticle
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 46);
    grad.addColorStop(0, 'rgba(244, 114, 182, 0.55)');
    grad.addColorStop(0.45, 'rgba(56, 189, 248, 0.26)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(52, 211, 153, 0.88)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (kind === 'globular') {
    // Bright dense stellar core + astronomical crossed-circle symbol
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
    grad.addColorStop(0, 'rgba(255, 248, 220, 0.82)');
    grad.addColorStop(0.5, 'rgba(253, 224, 160, 0.22)');
    grad.addColorStop(1, 'rgba(253, 224, 160, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 24, cy);
    ctx.lineTo(cx + 24, cy);
    ctx.moveTo(cx, cy - 24);
    ctx.lineTo(cx, cy + 24);
    ctx.stroke();
  } else {
    // Open cluster: crisp dotted ring
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
    ctx.lineWidth = 2.8;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class DeepSkyObjectsLayer {
  public readonly group: THREE.Group;
  private readonly textures: Record<DsoGlyphKind, THREE.CanvasTexture>;
  private readonly extraTextures: THREE.Texture[] = [];
  private readonly loader = new THREE.TextureLoader();
  private readonly sprites: Array<{ sprite: THREE.Sprite; dso: MessierDSO; baseSize: number }> = [];

  constructor() {
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    this.textures = {
      galaxy: createDsoTexture('galaxy'),
      nebula: createDsoTexture('nebula'),
      globular: createDsoTexture('globular'),
      open: createDsoTexture('open'),
    };
  }

  public setData(dsos: MessierDSO[]): void {
    for (const s of this.sprites) {
      this.group.remove(s.sprite);
      s.sprite.material.dispose();
    }
    this.sprites.length = 0;
    for (const t of this.extraTextures) t.dispose();
    this.extraTextures.length = 0;

    const R = 11400;
    const tmp = new THREE.Vector3();

    for (const dso of dsos) {
      const kind = classifyDso(dso.type);
      let map: THREE.Texture = this.textures[kind];
      if (dso.image) {
        const imgTex = this.loader.load(dso.image);
        imgTex.colorSpace = THREE.SRGBColorSpace;
        this.extraTextures.push(imgTex);
        map = imgTex;
      }
      const mat = new THREE.SpriteMaterial({
        map,
        transparent: true,
        opacity: dso.image ? 0.92 : 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(mat);
      eqDistToCartesian(dso.ra, dso.dec, R, tmp);
      sprite.position.copy(tmp);
      const baseSize = THREE.MathUtils.clamp(160 + Math.sqrt(Math.max(1, dso.sizeArcmin)) * 38, 180, 560);
      sprite.scale.set(baseSize, baseSize, 1);
      sprite.renderOrder = 3;
      this.group.add(sprite);
      this.sprites.push({ sprite, dso, baseSize });
    }
  }

  public update(params: {
    visible: boolean;
    skyMatrix: THREE.Matrix4;
    fovDeg: number;
    sunAltDeg: number;
    atmosphereOn: boolean;
    nightMode: boolean;
  }): void {
    this.group.visible = params.visible;
    if (!this.group.visible) return;

    this.group.matrix.copy(params.skyMatrix);
    this.group.matrixWorldNeedsUpdate = true;

    const dayFade = params.atmosphereOn
      ? 1.0 - THREE.MathUtils.clamp((params.sunAltDeg + 12) / 14, 0, 0.92)
      : 1.0;

    const fovFactor = THREE.MathUtils.clamp(params.fovDeg / 55, 0.14, 1.35);

    for (const item of this.sprites) {
      const mat = item.sprite.material as THREE.SpriteMaterial;
      mat.opacity = 0.72 * dayFade;
      if (params.nightMode) {
        mat.color.setHex(0xff3b3b);
      } else {
        mat.color.setHex(0xffffff);
      }
      const s = item.baseSize * fovFactor;
      item.sprite.scale.set(s, s, 1);
    }
  }

  public dispose(): void {
    for (const s of this.sprites) {
      this.group.remove(s.sprite);
      s.sprite.material.dispose();
    }
    this.sprites.length = 0;
    for (const t of this.extraTextures) t.dispose();
    this.extraTextures.length = 0;
    Object.values(this.textures).forEach((t) => t.dispose());
  }
}
