// Procedural Sky Dome & Milky Way Vertex Shader
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPos;
}
