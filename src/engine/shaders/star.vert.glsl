// Custom GLSL Vertex Shader for 1,000,000-star Planetarium renderer
// Projects J2000 heliocentric coordinates onto the observer's Horizontal celestial dome

attribute float aAbsMag;
attribute float aAppMag;
attribute vec3 aColor;
attribute float aSpectral;

uniform mat4 uSkyMatrix;
uniform float uFov;
uniform float uPixelRatio;
uniform float uMagLimit;
uniform float uBortleFactor;
uniform float uMinDist;
uniform float uMaxDist;
uniform float uSpectralMask;
uniform float uSunAltitude;
uniform float uAtmosphereOn;
uniform float uLandscapeOn;
uniform float uTime;
uniform float uBloomIntensity;
uniform float uStarScale;

varying vec3 vColor;
varying float vAlpha;
varying float vBright;
varying float vTwinkle;

void main() {
  // 1. Spectral class bitmask filter (0=O, 1=B, 2=A, 3=F, 4=G, 5=K, 6=M)
  float bit = floor(mod(uSpectralMask / pow(2.0, aSpectral), 2.0));
  if (bit < 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }

  // 2. Heliocentric distance filter (ly)
  float distLy = length(position);
  if (distLy < uMinDist || distLy > uMaxDist || distLy < 0.0001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }

  // Zooming into narrow FOV smoothly reveals fainter Gaia DR3 stars
  float fovGain = clamp(log(62.0 / max(uFov, 0.5)) * 1.45, 0.0, 7.5);
  // Light pollution raises sky floor modestly
  float bortlePenalty = uAtmosphereOn * uBortleFactor * 2.4;
  // Daylight & twilight wash out faint stars
  float dayPenalty = uAtmosphereOn * smoothstep(-15.0, 5.0, uSunAltitude) * 9.5;
  float dynamicLimit = min(uMagLimit + fovGain, 16.5) - bortlePenalty - dayPenalty;

  if (aAppMag > dynamicLimit + 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }

  vec3 eqDir = position / distLy;
  vec3 horDir = (uSkyMatrix * vec4(eqDir, 0.0)).xyz;

  // Gentle horizon extinction & fade below 0 deg when landscape is enabled
  float altSin = horDir.y;
  if (uLandscapeOn > 0.5 && altSin < -0.02) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  float horizonFade = uLandscapeOn > 0.5 ? smoothstep(-0.015, 0.03, altSin) : 1.0;

  // Atmospheric extinction near horizon
  float airmassDim = uAtmosphereOn * (1.0 - smoothstep(0.0, 0.35, max(altSin, 0.0))) * 0.42;
  float skyWash = clamp(1.0 - airmassDim, 0.25, 1.0);
  // Smooth magnitude cutoff fade
  float magFade = smoothstep(dynamicLimit + 0.5, dynamicLimit - 0.7, aAppMag);
  skyWash *= magFade;

  // Subtle atmospheric scintillation (stronger at low altitude for bright stars)
  float scintAmp = uAtmosphereOn * (0.03 + 0.11 * (1.0 - smoothstep(0.0, 0.45, max(altSin, 0.0))));
  float phase = dot(eqDir, vec3(127.1, 311.7, 74.7)) * 43.0;
  float twinkle = 1.0 + scintAmp * sin(uTime * 3.1 + phase) * cos(uTime * 1.9 - phase * 0.7);

  vec3 worldPos = horDir * 12000.0;
  vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPos;

  // Crisp optical Airy size from apparent magnitude, scaled by user-adjustable Star Size
  float fovScale = pow(60.0 / max(uFov, 0.6), 0.22);
  float rawSize = pow(10.0, -0.142 * (aAppMag - 4.0)) * 3.3 * uStarScale * fovScale * (0.68 + 0.32 * uBloomIntensity);
  float ptSize = clamp(rawSize * uPixelRatio, 1.2 * uPixelRatio, 46.0 * uPixelRatio);

  gl_PointSize = ptSize;

  // Realistic photometric flux falloff so faint stars remain crisp and visible at higher mag limits
  float fluxAlpha = clamp(pow(10.0, -0.23 * (aAppMag - 4.8)) * (0.85 + 0.15 * uStarScale), 0.045, 1.0);
  vAlpha = fluxAlpha * skyWash * horizonFade;
  vBright = clamp((2.2 - aAppMag) / 4.2, 0.0, 1.0);
  vColor = aColor;
  vTwinkle = twinkle;
}
