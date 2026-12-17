const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const VERTEX_SHADER = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform sampler2D uDay;
uniform sampler2D uLights;
uniform sampler2D uClouds;
uniform sampler2D uWater;
uniform vec2 uRes;
uniform float uCenterLon;
uniform float uCenterLat;
uniform float uPxPerDeg;
uniform float uDecl;
uniform float uSubLon;
uniform float uTime;
uniform float uCloudShift;
uniform float uCloudSat;
uniform float uCloudsOn;
uniform float uLightGain;

const float PI = 3.141592653589793;

vec2 llToUv(float lonDeg, float latDeg) {
  float lat = clamp(latDeg, -89.9, 89.9);
  return vec2(fract(lonDeg / 360.0 + 0.5), 0.5 - lat / 180.0);
}

void main() {
  // Convert device pixels into geography. gl_FragCoord starts at the bottom.
  float sx = gl_FragCoord.x;
  float sy = uRes.y - gl_FragCoord.y;
  float lonDeg = uCenterLon + (sx - uRes.x * 0.5) / uPxPerDeg;
  float latDeg = uCenterLat - (sy - uRes.y * 0.5) / uPxPerDeg;

  vec2 uv = llToUv(lonDeg, latDeg);
  float lat = radians(clamp(latDeg, -89.9, 89.9));
  float lon = radians(lonDeg);

  vec3 normal = vec3(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat));
  float subLon = radians(uSubLon);
  vec3 sunDir = vec3(cos(uDecl) * cos(subLon), cos(uDecl) * sin(subLon), sin(uDecl));
  float elev = dot(normal, sunDir);

  // --- Ordered satellite surface ---
  vec3 day = texture2D(uDay, uv).rgb;
  day = pow(day, vec3(1.04));
  float grey = dot(day, vec3(0.299, 0.587, 0.114));
  day = mix(vec3(grey), day, 1.10);
  day *= vec3(1.02, 1.0, 0.97);

  // --- Clouds: live satellite mask, or slowly drifting fallback ---
  float cloud = texture2D(uClouds, vec2(fract(uv.x + uCloudShift), uv.y)).r;
  cloud = mix(smoothstep(0.05, 0.90, cloud), cloud, uCloudSat);
  cloud *= uCloudsOn;

  // --- Sun glint on water ---
  float water = texture2D(uWater, uv).r;
  float facing = max(elev, 0.0);
  float glint = pow(facing, 92.0) * water * 0.46 + pow(facing, 9.0) * water * 0.055;

  vec3 dayCol = day * (1.0 - cloud * 0.72);
  dayCol += vec3(0.93, 0.96, 1.0) * (cloud * 0.74) * (0.55 + 0.45 * smoothstep(0.0, 0.35, elev));
  dayCol += vec3(1.0, 0.90, 0.74) * glint;

  // --- Night side: a dim earth, city lights added below ---
  vec3 nightCol = day * vec3(0.050, 0.072, 0.115) + vec3(0.006, 0.012, 0.024) * cloud;

  // Soft day/night terminator
  float dayMix = smoothstep(-0.10, 0.10, elev);
  vec3 col = mix(nightCol, dayCol, dayMix);

  // Warm twilight band right at the terminator
  float band = exp(-pow((elev - 0.005) / 0.085, 2.0));
  col += vec3(1.0, 0.38, 0.13) * band * (0.10 + 0.22 * cloud);

  // --- Tiny population-density lights (city lights proxy) ---
  float l0 = texture2D(uLights, uv).r;
  float lb = (
    texture2D(uLights, uv + vec2(0.0012, 0.0002)).r +
    texture2D(uLights, uv + vec2(-0.0010, -0.0003)).r +
    texture2D(uLights, uv + vec2(0.0004, 0.0014)).r +
    texture2D(uLights, uv + vec2(-0.0003, -0.0013)).r
  ) * 0.25;

  float twinkle = 0.88 + 0.12
    * sin(uTime * 1.9 + uv.y * 870.0 + uv.x * 1630.0)
    * sin(uTime * 1.3 + uv.x * 510.0 - uv.y * 290.0);

  vec3 warm = mix(vec3(1.0, 0.56, 0.24), vec3(1.0, 0.84, 0.60), smoothstep(0.25, 0.90, l0));
  vec3 lightLayer = warm * (l0 * 1.95 + lb * 0.78) * twinkle * uLightGain;

  // Bright on the night side; only a very faint warm density hint in daylight.
  col += lightLayer * ((1.0 - dayMix) * 1.38 + 0.05);
  col += vec3(1.0, 0.72, 0.42) * band * lb * 0.30;

  // Blend smoothly into deep polar ocean beyond the texture edges.
  float polar = smoothstep(90.0, 98.0, abs(latDeg));
  col = mix(col, vec3(0.010, 0.020, 0.042), polar);

  // Gentle optical vignette
  vec2 q = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - dot(q, q) * 0.22;

  gl_FragColor = vec4(col, 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Earth shader error: ${log}`);
  }
  return shader;
}

function createProgram(gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Earth program link error: ${log}`);
  }
  return program;
}

function createTexture(gl, image) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);

  const aniso =
    gl.getExtension('EXT_texture_filter_anisotropic') ||
    gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  if (aniso) {
    const max = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
    gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
  }
  return tex;
}

/** Realistic flat Earth renderer: satellite surface, clouds, sun glint, terminator and city lights. */
export class EarthRenderer {
  constructor(canvas, images) {
    this.canvas = canvas;
    const options = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    };
    const gl = canvas.getContext('webgl', options) || canvas.getContext('experimental-webgl', options);
    if (!gl) throw new Error('WebGL is needed to draw the Earth map.');
    this.gl = gl;

    this.program = createProgram(gl);
    gl.useProgram(this.program);

    this.uniforms = {};
    for (const name of [
      'uDay',
      'uLights',
      'uClouds',
      'uWater',
      'uRes',
      'uCenterLon',
      'uCenterLat',
      'uPxPerDeg',
      'uDecl',
      'uSubLon',
      'uTime',
      'uCloudShift',
      'uCloudSat',
      'uCloudsOn',
      'uLightGain',
    ]) {
      this.uniforms[name] = gl.getUniformLocation(this.program, name);
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(this.program, 'aPos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const dayTex = createTexture(gl, images.day);
    const lightsTex = createTexture(gl, images.lights);
    const cloudsTex = createTexture(gl, images.clouds);
    this.cloudsTex = cloudsTex;
    this.cloudsLive = false;
    this.cloudsVisible = true;
    const waterTex = createTexture(gl, images.water);

    const units = [
      [dayTex, 0, 'uDay'],
      [lightsTex, 1, 'uLights'],
      [cloudsTex, 2, 'uClouds'],
      [waterTex, 3, 'uWater'],
    ];
    for (const [tex, unit, name] of units) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(this.uniforms[name], unit);
    }

    gl.clearColor(0.012, 0.026, 0.055, 1);

    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
    });
  }

  resize(width, height, dpr) {
    const w = Math.max(1, Math.round(width * dpr));
    const h = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  /** Replace the cloud density texture, for example with fresh satellite imagery. */
  setClouds(source, { live = false } = {}) {
    const gl = this.gl;
    const texture = createTexture(gl, source);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (this.cloudsTex) gl.deleteTexture(this.cloudsTex);
    this.cloudsTex = texture;
    this.cloudsLive = live;
  }

  /** Show or hide the cloud layer without discarding the loaded texture. */
  setCloudsVisible(visible) {
    this.cloudsVisible = Boolean(visible);
  }

  render({ camera, sun, timeSec }) {
    const { gl, uniforms } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const pxPerDeg = (this.canvas.width / 360) * camera.zoom;

    gl.uniform2f(uniforms.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(uniforms.uCenterLon, camera.lon);
    gl.uniform1f(uniforms.uCenterLat, camera.lat);
    gl.uniform1f(uniforms.uPxPerDeg, pxPerDeg);
    gl.uniform1f(uniforms.uDecl, sun.declRad);
    gl.uniform1f(uniforms.uSubLon, sun.subLonDeg);
    gl.uniform1f(uniforms.uTime, timeSec);
    gl.uniform1f(uniforms.uCloudShift, this.cloudsLive ? 0 : timeSec * 0.00055);
    gl.uniform1f(uniforms.uCloudSat, this.cloudsLive ? 1 : 0);
    gl.uniform1f(uniforms.uCloudsOn, this.cloudsVisible ? 1 : 0);
    // Zoomed-in city clusters stay granular instead of blowing out to white.
    gl.uniform1f(uniforms.uLightGain, clamp(1.0 - Math.max(0, camera.zoom - 1.5) * 0.16, 0.55, 1.0));

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
