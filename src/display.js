import * as THREE from "three";

// The incoming frame is already in display colours. Only blend across a
// stair-step in a high-contrast contour, preserving interior texture and eyes.
function edgeFilter() {
  const target = new THREE.WebGLRenderTarget(2, 2, { resolveDepthBuffer: false });
  const uniforms = {
    frame: { value: target.texture },
    pixel: { value: new THREE.Vector2() },
    native: { value: false },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 coord;
      void main(){
        coord = uv;
        gl_Position = vec4(position.xy,0.,1.);
      }
    `,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D frame;
      uniform vec2 pixel;
      uniform bool native;
      float luminance(vec3 color) { return dot(color, vec3(0.24,0.61,0.15)); }
      void main(){
        vec3 c = texture2D(frame,coord).rgb;
        if (native) { gl_FragColor = vec4(c,1.); return; }
        vec2 x = vec2(pixel.x,0.);
        vec2 y = vec2(0.,pixel.y);
        float a = luminance(texture2D(frame, coord-x).rgb);
        float b = luminance(texture2D(frame, coord+x).rgb);
        float d = luminance(texture2D(frame, coord-y).rgb);
        float e = luminance(texture2D(frame, coord+y).rgb);
        float contrast = max(abs(a-b),abs(d-e));
        if (contrast > 0.045) {
          vec2 tangent = vec2(d-e,b-a)/contrast;
          vec3 pair = texture2D(frame,coord+tangent*pixel*0.77).rgb
                    + texture2D(frame,coord-tangent*pixel*0.77).rgb;
          float edge = smoothstep(0.045,0.20,contrast);
          c = mix(c, 0.5*pair, 0.63*edge);
        }
        gl_FragColor = vec4(c,1.);
      }
    `,
  });
  const pass = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  pass.frustumCulled = false;
  return { pass, target, uniforms };
}

export function createDisplay(canvas, pixels, quality) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance", antialias: false });
  // Our shaders emit display RGB directly. A matching pass-through transfer
  // function lets the canvas and the photo target share compiled programs.
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const filter = edgeFilter();
  const ratioLimit = renderer.capabilities.maxTextureSize;
  let level = 0;
  let steady = 0;
  let direct = false;
  function dimensions(mode, photo = false) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    const limit = mode === "speed" ? 2000000 : mode === "native" ? 8500000 : 4200000;
    const longest = Math.max(w, h);
    const density = photo ? Math.max(devicePixelRatio, 1920 / longest) : devicePixelRatio;
    const dpr = Math.min(density, Math.sqrt(limit / (w * h)), ratioLimit / longest);
    const scale = mode === "auto" ? 1 - level * 0.1 : 1;
    const width = 2 * Math.round((w * dpr * scale) / 2);
    const height = 2 * Math.round((h * dpr * scale) / 2);
    return { width, height, dpr };
  }

  function resize() {
    const mode = quality.value;
    const { width, height, dpr } = dimensions(mode);
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
    pixels.value = height;
    // Dense screens already give the silhouettes more samples per CSS
    // pixel. Avoid an extra fullscreen texture pass on those screens.
    direct = mode === "speed" || (mode === "auto" && (dpr >= 1.25 || level > 0));
    if (direct) {
      filter.target.setSize(2, 2);
      return;
    }
    const samples = mode === "native" ? 4 : 0;
    if (samples !== filter.target.samples) filter.target.dispose();
    filter.target.samples = samples;
    filter.target.setSize(width, height);
    filter.uniforms.native.value = mode === "native";
    filter.uniforms.pixel.value.set(1 / width, 1 / height);
  }

  // Resize just the drawing buffer. Never move the camera or reset the
  // school as the GPU load changes. Recover detail more slowly than we shed it.
  function adapt(fps, slowFraction) {
    if (quality.value !== "auto") return;
    if (fps < 53 || slowFraction > 0.095) steady = Math.min(0, steady) - 1;
    else if (fps >= 58 && slowFraction < 0.025) steady = Math.max(0, steady) + (fps > 77 ? 2 : 1);
    else steady = 0;
    if (steady > -2 && steady < 10) return;
    const previous = level;
    level = THREE.MathUtils.clamp(level + (steady < 0 ? 1 : -1), 0, 3);
    steady = 0;
    if (level !== previous) resize();
  }

  function draw(scene, camera) {
    if (direct) return renderer.render(scene, camera);
    renderer.setRenderTarget(filter.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(filter.pass, camera);
  }

  // Render one exposure independently of the live resolution. Queue the
  // transfer on the GPU, then collect the result only after its fence signals.
  async function photograph(scene, camera) {
    const { width, height } = dimensions("native", true);
    const reuse = filter.target.samples === 4 && filter.target.width === width && filter.target.height === height;
    const target = reuse
      ? filter.target
      : new THREE.WebGLRenderTarget(width, height, { samples: 4, resolveDepthBuffer: false });
    const gl = renderer.getContext();
    const buffer = gl.createBuffer();
    const length = width * height * 4;
    let fence;
    try {
      pixels.value = height;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      pixels.value = canvas.height;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, length, gl.STREAM_READ);
      // With a pixel pack buffer bound, readPixels takes a byte offset.
      renderer.readRenderTargetPixels(target, 0, 0, width, height, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let state;
      do {
        await new Promise((resolve) => setTimeout(resolve, 12));
        state = gl.clientWaitSync(fence, 0, 0);
      } while (state === gl.TIMEOUT_EXPIRED);
      if (state === gl.WAIT_FAILED) throw new Error("Photo transfer failed");
      const rgba = new Uint8ClampedArray(length);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, rgba);
      return { width, height, rgba };
    } finally {
      pixels.value = canvas.height;
      renderer.setRenderTarget(null);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      if (fence) gl.deleteSync(fence);
      gl.deleteBuffer(buffer);
      if (!reuse) target.dispose();
    }
  }
  return {
    draw,
    adapt,
    photograph,
    // Only show the active adapter locally when the user opens settings.
    adapterName() {
      const gl = renderer.getContext();
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      if (!info) return "";
      const label = gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
      return label.match(/^ANGLE \([^,]+, (.+?)(?: \(0x| Direct3D|, )/)?.[1] ?? label;
    },
    prepare: (scene, camera) => renderer.compileAsync(scene, camera),
    reset() {
      level = steady = 0;
      resize();
    },
  };
}
