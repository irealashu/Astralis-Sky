// Custom GLSL Fragment Shader for crisp optical Airy/Gaussian star sprites

uniform float uBloomIntensity;
uniform float uNightMode;

varying vec3 vColor;
varying float vAlpha;
varying float vBright;
varying float vTwinkle;

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float r = length(uv);
  if (r > 0.5) discard;

  // Incandescent pinpoint core + soft Planckian spectral halo
  float core = exp(-r * r * 44.0);
  float halo = exp(-r * r * (10.5 - 3.0 * clamp(uBloomIntensity - 0.5, 0.0, 1.5))) * 0.52 * uBloomIntensity;

  // Delicate optical diffraction spikes on the very brightest stars (mag < ~2.0)
  float spike = 0.0;
  if (vBright > 0.2) {
    float sx = exp(-abs(uv.y) * 46.0) * exp(-abs(uv.x) * 7.5);
    float sy = exp(-abs(uv.x) * 46.0) * exp(-abs(uv.y) * 7.5);
    spike = (sx + sy) * vBright * 0.28 * uBloomIntensity;
  }

  float intensity = (core + halo + spike) * vTwinkle;
  // Blend core toward pure white while keeping halo saturated in spectral color
  vec3 tint = mix(vColor, vec3(1.0), clamp(core * 0.85, 0.0, 1.0));

  float alpha = clamp(intensity * vAlpha, 0.0, 1.0);
  if (alpha < 0.004) discard;

  vec3 finalCol = tint * alpha;

  // Night-vision red-light preservation mode
  if (uNightMode > 0.5) {
    float lum = dot(finalCol, vec3(0.299, 0.587, 0.114));
    finalCol = vec3(lum * 1.15, lum * 0.07, lum * 0.05);
  }

  gl_FragColor = vec4(finalCol, alpha);
}
