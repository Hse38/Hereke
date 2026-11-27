/**
 * Metal shaderSource portu (GLSL ES 3.00).
 * std140 yerleşimi (float indeksi):
 * 0 view, 2 cam, 4 rugSize, 6 shadowOffset, 8 shadowLift, 9 shadowAlpha, 10 cornerRadius, 12 origin.
 * Tam ekran üçgeninin uv'si GL doku orijinine göre (alt-sol = 0). Metal'deki 1-p.y çevrilmez.
 */

export const uniformFloats = 16

const block = `
layout(std140) uniform U {
  vec2 view;
  float cam;
  vec2 rugSize;
  vec2 shadowOffset;
  float shadowLift;
  float shadowAlpha;
  float cornerRadius;
  vec2 origin;
};

float roundedDist(vec2 uv) {
  vec2 p = (uv - 0.5) * rugSize;
  float r = min(cornerRadius, min(rugSize.x, rugSize.y) * 0.5);
  vec2 q = abs(p) - (rugSize * 0.5 - r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec4 projectPos(vec3 p) {
  float s = cam / (cam - p.z);
  vec2 h = view * 0.5;
  vec2 q = (p.xy - (origin + h)) * s / h;
  return vec4(q, 0.5 - p.z / 4000.0, 1.0);
}

float keepU() {
  return cam + shadowLift + shadowAlpha + cornerRadius
    + view.x + view.y + rugSize.x + rugSize.y
    + shadowOffset.x + shadowOffset.y + origin.x + origin.y;
}
`

export const rugVs = `#version 300 es
precision highp float;
${block}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec2 aUv;
out vec3 vNrm;
out vec2 vUv;
void main() {
  gl_Position = projectPos(aPos);
  if (keepU() < -1e30) gl_Position.x = 0.0;
  vNrm = aNrm;
  vUv = aUv;
}
`

export const rugFs = `#version 300 es
precision highp float;
${block}
in vec3 vNrm;
in vec2 vUv;
uniform sampler2D tex;
out vec4 frag;
void main() {
  vec3 n = normalize(vNrm * vec3(1.6, 1.6, 1.0));
  vec3 c = texture(tex, vec2(vUv.x, 1.0 - vUv.y)).rgb;
  if (!gl_FrontFacing) {
    n = -n;
    float g = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(c, vec3(g), 0.35) * 0.72;
  }
  vec3 L = normalize(vec3(-0.5, 0.6, 0.65));
  float shade = 0.28 + 0.72 * max(dot(n, L), 0.0) / L.z;
  float sd = roundedDist(vUv);
  if (sd > 0.02) discard;
  float edge = smoothstep(0.6, 2.2, -sd);
  c *= mix(0.55, 1.0, edge);
  frag = vec4(c * min(shade, 1.3), 1.0);
}
`

export const shadowVs = `#version 300 es
precision highp float;
${block}
layout(location = 0) in vec3 aPos;
layout(location = 2) in vec2 aUv;
out vec2 vUv;
void main() {
  vec2 g = aPos.xy + shadowOffset + vec2(0.30, -0.42) * aPos.z * shadowLift;
  vec2 h = view * 0.5;
  gl_Position = vec4((g - (origin + h)) / h, 0.0, 1.0);
  if (keepU() < -1e30) gl_Position.x = 0.0;
  vUv = aUv;
}
`

export const shadowFs = `#version 300 es
precision highp float;
${block}
in vec2 vUv;
out vec4 frag;
void main() {
  if (roundedDist(vUv) > 0.02) discard;
  frag = vec4(1.0, 0.0, 0.0, 1.0);
}
`

export const fullVs = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  vUv = p;
}
`

export const compositeFs = `#version 300 es
precision highp float;
${block}
in vec2 vUv;
uniform sampler2D mask;
out vec4 frag;
void main() {
  float a = texture(mask, vUv).r * shadowAlpha;
  if (keepU() < -1e30) a = 0.0;
  frag = vec4(0.0, 0.0, 0.0, a);
}
`

export const blurVs = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  vUv = p;
}
`

export const spriteVs = `#version 300 es
precision highp float;
${block}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = projectPos(aPos);
  if (keepU() < -1e30) gl_Position.x = 0.0;
}
`

export const spriteFs = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D tex;
uniform float shade;
out vec4 fragColor;
void main() {
  vec4 c = texture(tex, vUv);
  float a = c.a * abs(shade);
  if (shade < 0.0) fragColor = vec4(0.0, 0.0, 0.0, a);
  else fragColor = vec4(c.rgb * a, a);
}
`

export const blurFs = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D tex;
uniform vec2 dir;
uniform float kernel[31];
out vec4 frag;
void main() {
  float a = 0.0;
  for (int i = 0; i < 31; i++) {
    a += texture(tex, vUv + dir * float(i - 15)).r * kernel[i];
  }
  frag = vec4(a, 0.0, 0.0, 1.0);
}
`
