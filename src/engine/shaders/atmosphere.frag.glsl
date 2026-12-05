// Procedural Rayleigh + Mie Atmospheric Scattering Dome & Procedural Milky Way Band
// 100% mathematical / procedural — zero external or copyrighted skybox textures.

uniform vec3 uSunDir;          // Unit sun direction in Horizontal frame (+Y zenith, -Z north)
uniform float uSunAltitude;    // Sun altitude in degrees
uniform float uAtmosphereOn;   // 0.0 or 1.0
uniform float uBortleFactor;   // 0.0 (pristine dark sky) .. 1.0 (urban light dome)
uniform mat4 uSkyMatrix;       // Equatorial -> Horizontal matrix (transpose = Horizontal -> Equatorial)
uniform float uNightMode;      // 0.0 or 1.0

varying vec3 vDir;

// Lightweight procedural 3D value noise & FBM for subtle Milky Way starlight clouds & dust rifts
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p = p * 2.07 + vec3(13.1, -7.4, 5.9);
    a *= 0.48;
  }
  return v;
}

// Compute procedural Milky Way glow from an equatorial J2000 unit direction
vec3 computeMilkyWay(vec3 eqDir) {
  // Exact IAU J2000 Galactic basis in our equatorial frame (x=0h, y=NCP, z=-6h):
  // Galactic Center (RA=17h45.6m=266.405deg, Dec=-28.936deg):
  vec3 gCenter = normalize(vec3(-0.054875, -0.483835, 0.873437));
  // North Galactic Pole (RA=12h51.4m=192.8595deg, Dec=+27.1283deg):
  vec3 gNorth = normalize(vec3(-0.867666, 0.455984, 0.198076));
  vec3 gEast = normalize(cross(gNorth, gCenter));

  float bSin = dot(eqDir, gNorth);
  float bAbs = abs(bSin);
  float gcDot = dot(eqDir, gCenter);
  float geDot = dot(eqDir, gEast);

  // Thin galactic plane + broader central bulge around Sagittarius
  float planeBand = exp(-bAbs * bAbs * 24.0);
  float bulge = exp(-bAbs * bAbs * 11.0) * smoothstep(-0.2, 0.95, gcDot);

  vec3 galPos = vec3(gcDot, bSin * 2.2, geDot);
  float cloud = fbm(galPos * 3.8 + vec3(2.1));
  float fine = fbm(galPos * 9.5 - vec3(4.3));

  // Great Rift dark dust lane slicing the galactic equator
  float riftMask = exp(-pow(bSin - 0.02 * (cloud - 0.5), 2.0) * 140.0);
  float dust = smoothstep(0.36, 0.72, fine) * riftMask * smoothstep(-0.3, 0.7, gcDot);

  float density = (planeBand * (0.45 + 0.85 * cloud) + bulge * 0.75) * (1.0 - 0.72 * dust);
  density = max(0.0, density - 0.08);

  // Subtle warm-gold core transitioning to cool silver-blue outer spiral arms
  vec3 outerTint = vec3(0.11, 0.15, 0.24);
  vec3 coreTint = vec3(0.24, 0.21, 0.17);
  vec3 mwCol = mix(outerTint, coreTint, smoothstep(0.2, 0.92, gcDot));

  return mwCol * density * 0.55;
}

void main() {
  vec3 dir = normalize(vDir);

  // Recover J2000 equatorial direction for procedural Milky Way
  mat3 invSky = transpose(mat3(uSkyMatrix));
  vec3 eqDir = normalize(invSky * dir);

  float h = max(dir.y, 0.0);
  float belowFade = smoothstep(-0.18, 0.02, dir.y);

  // Base deep night sky
  vec3 nightZenith = vec3(0.012, 0.018, 0.036);
  vec3 nightHorizon = mix(vec3(0.022, 0.034, 0.062), vec3(0.14, 0.11, 0.085), uBortleFactor * 0.75);
  vec3 col = mix(nightHorizon, nightZenith, pow(h, 0.55));

  // Add subtle Milky Way when sky is dark
  float darkSkyFactor = 1.0 - smoothstep(-14.0, -3.0, uSunAltitude) * uAtmosphereOn;
  float bortleMwFade = 1.0 - uBortleFactor * 0.78 * uAtmosphereOn;
  vec3 mw = computeMilkyWay(eqDir) * darkSkyFactor * bortleMwFade * mix(1.0, smoothstep(-0.02, 0.18, dir.y), uAtmosphereOn);
  col += mw;

  if (uAtmosphereOn > 0.5) {
    // Twilight & daylight progression driven smoothly by solar altitude
    float astroTw = smoothstep(-18.0, -6.0, uSunAltitude);
    float civilTw = smoothstep(-8.0, 2.0, uSunAltitude);
    float dayAmt  = smoothstep(-2.0, 14.0, uSunAltitude);

    float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
    float horizonGlow = pow(1.0 - h, 4.0);

    // Rayleigh blue sky (daylight)
    vec3 dayZenith = vec3(0.09, 0.26, 0.56);
    vec3 dayHorizon = vec3(0.50, 0.68, 0.86);
    vec3 daySky = mix(dayHorizon, dayZenith, pow(h, 0.58));

    // Twilight indigo & golden/coral horizon band toward sun azimuth
    vec3 twZenith = vec3(0.03, 0.07, 0.19);
    vec3 twHorizon = vec3(0.18, 0.24, 0.42);
    vec3 twSky = mix(twHorizon, twZenith, pow(h, 0.5));

    // Blend night -> twilight -> daylight
    vec3 skyAtmo = mix(col, twSky, astroTw * 0.85);
    skyAtmo = mix(skyAtmo, daySky, dayAmt);

    // Golden-hour / sunset solar horizon scattering band
    float sunsetBand = (1.0 - dayAmt * 0.85) * smoothstep(-15.0, -1.0, uSunAltitude);
    float sunAzFocus = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + vec3(1e-5))), 0.0), 3.0);
    vec3 warmScatter = vec3(0.95, 0.46, 0.18) * horizonGlow * (0.28 + 0.72 * sunAzFocus) * sunsetBand * 0.85;

    // Mie forward scattering solar aureole
    float miePhase = pow(sunCos, 10.0) * 0.25 + pow(sunCos, 96.0) * 0.55;
    vec3 sunAureole = mix(vec3(1.0, 0.58, 0.26), vec3(1.0, 0.96, 0.88), dayAmt) * miePhase * civilTw;

    col = (skyAtmo + warmScatter + sunAureole) * belowFade + vec3(0.008, 0.011, 0.018) * (1.0 - belowFade);
  }

  if (uNightMode > 0.5) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = vec3(lum * 1.15, lum * 0.055, lum * 0.04);
  }

  gl_FragColor = vec4(col, 1.0);
}
