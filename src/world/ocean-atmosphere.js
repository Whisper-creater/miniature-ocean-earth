import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { lightingPresets, planetConfig } from "../config.js";
import { createRandom } from "../random.js";
import { sampleCrustRadius } from "./planet-field.js";

const tmpDir = new THREE.Vector3();

export function createOceanAndAtmosphere(scene) {
  const defaultPreset = lightingPresets[0];
  const root = new THREE.Group();
  root.name = "ocean-and-atmosphere";
  scene.add(root);

  const oceanUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: defaultPreset.sunDirection.clone() },
    uSunColor: { value: defaultPreset.sunColor.clone() },
    uShallowColor: { value: defaultPreset.shallowWaterColor.clone() },
    uDeepColor: { value: defaultPreset.deepWaterColor.clone() },
    uAtmosphereColor: { value: defaultPreset.atmosphereColor.clone() },
    uUnderwaterBlend: { value: 0 },
  };

  const { outerOcean, innerOcean } = buildOceanShells(oceanUniforms);
  root.add(outerOcean);
  root.add(innerOcean);

  // High-altitude wispy translucent Earth cirrus cloud-veil layer drifting smoothly overhead
  const cloudVeil = buildHighCloudVeil(defaultPreset);
  root.add(cloudVeil.mesh);

  // Razor-crisp thin Rayleigh atmospheric rim (eliminates the blurry fuzzy blue shell!)
  const atmosphereUniforms = {
    uSunDir: { value: defaultPreset.sunDirection.clone() },
    uAtmosphereColor: { value: defaultPreset.atmosphereColor.clone() },
    uIntensity: { value: defaultPreset.atmosphereIntensity },
    uUnderwaterBlend: { value: 0 },
  };
  const atmosphereMesh = buildCrispAtmosphereShell(atmosphereUniforms);
  root.add(atmosphereMesh);

  // Real visible 3D Sun + warm solar corona, cratered 3D Moon, distant ringed planet & rich starry cosmos!
  const celestial = buildCelestialBodies(defaultPreset);
  root.add(celestial.group);

  const starfield = buildSpaceBackdrop();
  root.add(starfield.group);

  const marineSnow = buildUnderwaterMarineSnow();
  root.add(marineSnow.points);

  const underwaterFog = new THREE.FogExp2(defaultPreset.underwaterFogColor.getHex(), 0.0);
  scene.fog = underwaterFog;

  let currentPreset = defaultPreset;

  return {
    root,

    applyLightingPreset(preset) {
      currentPreset = preset;
      const activeLightDir = preset.isNight ? preset.moonDirection : preset.sunDirection;
      oceanUniforms.uSunDir.value.copy(activeLightDir).normalize();
      oceanUniforms.uSunColor.value.copy(preset.sunColor);
      oceanUniforms.uShallowColor.value.copy(preset.shallowWaterColor);
      oceanUniforms.uDeepColor.value.copy(preset.deepWaterColor);
      oceanUniforms.uAtmosphereColor.value.copy(preset.atmosphereColor);

      atmosphereUniforms.uSunDir.value.copy(activeLightDir).normalize();
      atmosphereUniforms.uAtmosphereColor.value.copy(preset.atmosphereColor);
      atmosphereUniforms.uIntensity.value = preset.atmosphereIntensity;

      celestial.applyPreset(preset);
      underwaterFog.color.copy(preset.underwaterFogColor);
    },

    update(time, cameraPosition, sunDir, moonDir) {
      oceanUniforms.uTime.value = time;
      if (sunDir) {
        oceanUniforms.uSunDir.value.copy(sunDir).normalize();
        atmosphereUniforms.uSunDir.value.copy(sunDir).normalize();
      }
      const cameraDist = cameraPosition ? cameraPosition.length() : planetConfig.defaultOrbitDistance;
      // Hysteresis-buffered smooth underwater blend driven by actual camera radial depth
      const underwaterBlend = THREE.MathUtils.smoothstep(
        planetConfig.seaRadius + 0.12 - cameraDist,
        0,
        0.72,
      );
      oceanUniforms.uUnderwaterBlend.value = underwaterBlend;
      atmosphereUniforms.uUnderwaterBlend.value = underwaterBlend;

      outerOcean.visible = underwaterBlend < 0.96;
      innerOcean.visible = underwaterBlend > 0.02;
      atmosphereMesh.visible = underwaterBlend < 0.85;
      cloudVeil.update(time, underwaterBlend, sunDir);
      celestial.update(time, underwaterBlend, sunDir, moonDir);

      underwaterFog.density = currentPreset.underwaterFogDensity * underwaterBlend;
      marineSnow.update(time, underwaterBlend);
      starfield.update(time, underwaterBlend);

      return underwaterBlend;
    },
  };
}

function buildOceanShells(uniforms) {
  const rawGeo = new THREE.IcosahedronGeometry(planetConfig.seaRadius, 30);
  rawGeo.deleteAttribute("uv");
  rawGeo.deleteAttribute("normal");
  const geometry = mergeVertices(rawGeo, 1e-4);
  rawGeo.dispose();

  const posAttr = geometry.attributes.position;
  const depths = new Float32Array(posAttr.count);

  for (let i = 0; i < posAttr.count; i += 1) {
    tmpDir.fromBufferAttribute(posAttr, i).normalize();
    const crustR = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
    depths[i] = planetConfig.seaRadius - crustR;
  }

  geometry.setAttribute("aDepth", new THREE.BufferAttribute(depths, 1));
  geometry.computeVertexNormals();

  // Crisp, crystal-clear glass-like ocean surface (NO muddy milky blue film!)
  const outerMaterial = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aDepth;
      varying float vDepth;
      varying vec3 vWorldPos;
      varying vec3 vNormalDir;
      varying vec3 vUnitDir;

      void main() {
        vDepth = aDepth;
        vec3 unitDir = normalize(position);
        vUnitDir = unitDir;
        float wave =
          sin(unitDir.x * 18.0 + uTime * 1.6) * 0.02 +
          cos(unitDir.y * 20.0 - uTime * 1.3) * 0.018 +
          sin(unitDir.z * 18.0 + uTime * 1.45) * 0.02;
        float waveMask = smoothstep(0.0, 0.55, aDepth);
        vec3 displaced = position + unitDir * wave * waveMask;
        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalDir = normalize(mat3(modelMatrix) * unitDir);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uAtmosphereColor;
      uniform float uUnderwaterBlend;

      varying float vDepth;
      varying vec3 vWorldPos;
      varying vec3 vNormalDir;
      varying vec3 vUnitDir;

      void main() {
        if (vDepth < -0.015) discard;

        vec3 N = normalize(vNormalDir);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // Crisp high-frequency ocean wave micro-normals
        vec3 p = vUnitDir * 22.0;
        vec3 ripple = vec3(
          sin(p.x * 2.2 + uTime * 1.8 + cos(p.z * 2.0 - uTime * 1.1)),
          sin(p.y * 2.4 - uTime * 1.5 + cos(p.x * 2.1 + uTime * 0.9)),
          cos(p.z * 2.3 + uTime * 1.6 + sin(p.y * 1.9 - uTime * 1.2))
        ) * 0.055;
        N = normalize(N + ripple);

        // Sebastian Lague-style Beer-Lambert per-channel optical absorption:
        // Red absorbs fastest, green moderate, blue slowest -> crisp turquoise shallows to rich sapphire depths!
        vec3 absorption = vec3(0.72, 0.22, 0.085);
        float opticalDepth = max(0.0, vDepth) * 1.15;
        vec3 transmittance = exp(-absorption * opticalDepth);
        vec3 deepScatter = mix(uDeepColor, uShallowColor, transmittance.g * 0.65);

        // Sharp physical Schlick Fresnel reflection (eliminates wide muddy blue haze!)
        float cosTheta = max(dot(N, V), 0.0);
        float fresnel = 0.03 + 0.97 * pow(1.0 - cosTheta, 5.0);
        float sunTerm = 0.28 + 0.78 * smoothstep(-0.18, 0.75, dot(N, L));
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 180.0) * smoothstep(-0.05, 0.35, dot(N, L));

        vec3 waterCol = deepScatter * sunTerm;

        // Crisp delicate surf foam hugging beaches
        float foamNoise = 0.5 + 0.5 * sin(vUnitDir.x * 54.0 + uTime * 2.2) * cos(vUnitDir.z * 54.0 - uTime * 1.8);
        float shoreBand = smoothstep(0.20, 0.01, vDepth) * smoothstep(-0.015, 0.035, vDepth);
        float foam = shoreBand * (0.65 + 0.35 * foamNoise);

        vec3 skyReflect = mix(vec3(0.06, 0.14, 0.28), uAtmosphereColor * 1.18, smoothstep(-0.2, 0.6, dot(N, L)));
        vec3 col = mix(waterCol, skyReflect, fresnel * 0.72);
        col += uSunColor * spec * 1.45;
        col = mix(col, vec3(0.96, 0.99, 1.0), foam * 0.85);

        // Optical opacity driven directly by Beer-Lambert absorption (crystal clear shallows, rich translucent depths)
        float absorbAlpha = 1.0 - (transmittance.r * 0.35 + transmittance.g * 0.45 + transmittance.b * 0.20);
        float alpha = clamp(absorbAlpha * 0.66, 0.10, 0.52);
        alpha = max(alpha, fresnel * 0.72);
        alpha = max(alpha, spec * 0.90);
        alpha = max(alpha, foam * 0.86);
        alpha *= (1.0 - uUnderwaterBlend);

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.90));
      }
    `,
  });

  const outerOcean = new THREE.Mesh(geometry, outerMaterial);
  outerOcean.renderOrder = 5;

  const innerMaterial = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      attribute float aDepth;
      varying float vDepth;
      varying vec3 vWorldPos;
      varying vec3 vUnitDir;

      void main() {
        vDepth = aDepth;
        vUnitDir = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform float uUnderwaterBlend;

      varying float vDepth;
      varying vec3 vWorldPos;
      varying vec3 vUnitDir;

      void main() {
        if (vDepth < 0.0) discard;
        vec3 N = -normalize(vUnitDir);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        float ripple = sin(vUnitDir.x * 28.0 + uTime * 2.5) * cos(vUnitDir.z * 28.0 - uTime * 2.1);
        float snell = pow(max(dot(N, V), 0.0), 1.6);
        float sunGlow = pow(max(dot(normalize(vUnitDir), L), 0.0), 6.0);

        vec3 ceilingCol = mix(uDeepColor * 1.15, uShallowColor * 1.35, snell);
        ceilingCol += uSunColor * (sunGlow * 0.85 + max(0.0, ripple) * 0.16 * snell);

        float alpha = mix(0.55, 0.22, snell) * uUnderwaterBlend;
        gl_FragColor = vec4(ceilingCol, clamp(alpha, 0.0, 0.68));
      }
    `,
  });

  const innerOcean = new THREE.Mesh(geometry, innerMaterial);
  innerOcean.renderOrder = 5;
  innerOcean.visible = false;

  return { outerOcean, innerOcean };
}

/**
 * High-altitude delicate swirling cirrus cloud veil (adds realistic Earth weather bands
 * visible from Space and overhead in Land View without obscuring continents or reefs).
 */
function buildHighCloudVeil(defaultPreset) {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: defaultPreset.sunDirection.clone() },
    uUnderwaterBlend: { value: 0 },
  };

  const geo = new THREE.SphereGeometry(planetConfig.seaRadius + 1.48, 40, 28);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uUnderwaterBlend;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        // Slowly rotating wispy trade-wind cloud bands
        float rot = uTime * 0.018;
        float c = cos(rot);
        float s = sin(rot);
        vec3 p = vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c);

        float swirl1 = sin(p.x * 5.2 + cos(p.z * 4.4 + p.y * 3.8)) * cos(p.y * 6.5 - p.z * 3.2);
        float swirl2 = sin(p.z * 9.5 - p.x * 7.2 + sin(p.y * 8.0)) * 0.55;
        float density = smoothstep(0.36, 0.86, 0.5 + 0.5 * (swirl1 * 0.72 + swirl2 * 0.48));
        // Fade gently at extreme poles
        density *= smoothstep(0.98, 0.78, abs(d.y));

        float sunLit = 0.42 + 0.58 * smoothstep(-0.2, 0.65, dot(d, normalize(uSunDir)));
        vec3 col = vec3(0.96, 0.98, 1.0) * sunLit;
        float alpha = density * 0.28 * (1.0 - uUnderwaterBlend);

        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 7;

  return {
    mesh,
    update(time, underwaterBlend, sunDir) {
      uniforms.uTime.value = time;
      uniforms.uUnderwaterBlend.value = underwaterBlend;
      if (sunDir) {
        uniforms.uSunDir.value.copy(sunDir).normalize();
      }
      mesh.visible = underwaterBlend < 0.75;
    },
  };
}

/**
 * Bruneton-inspired Thin-Layer Rayleigh Atmospheric Scattering (6-step ray-march):
 * Computes true optical depth along the grazing atmospheric shell weighted by solar illumination,
 * so the crisp blue limb appears ONLY on the sunlit horizon & never wraps the whole globe in blurry fog!
 */
function buildCrispAtmosphereShell(uniforms) {
  const geometry = new THREE.SphereGeometry(planetConfig.atmosphereRadius, 48, 36);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      uPlanetRadius: { value: planetConfig.seaRadius },
      uAtmoRadius: { value: planetConfig.atmosphereRadius },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uAtmosphereColor;
      uniform float uIntensity;
      uniform float uUnderwaterBlend;
      uniform float uPlanetRadius;
      uniform float uAtmoRadius;
      varying vec3 vWorldPos;

      vec2 raySphere(vec3 ro, vec3 rd, float rad) {
        float b = dot(ro, rd);
        float c = dot(ro, ro) - rad * rad;
        float h = b * b - c;
        if (h < 0.0) return vec2(-1.0);
        h = sqrt(h);
        return vec2(-b - h, -b + h);
      }

      void main() {
        vec3 ro = cameraPosition;
        vec3 rd = normalize(vWorldPos - ro);
        vec3 sunDir = normalize(uSunDir);

        vec2 atmoHit = raySphere(ro, rd, uAtmoRadius);
        if (atmoHit.y < 0.0) discard;

        float tStart = max(0.0, atmoHit.x);
        float tEnd = atmoHit.y;

        // Truncate ray at the solid planet/ocean sphere so scattering hugs ONLY the grazing limb!
        vec2 planetHit = raySphere(ro, rd, uPlanetRadius * 0.992);
        if (planetHit.x > 0.0) {
          tEnd = min(tEnd, planetHit.x);
        }

        float rayLen = max(0.0, tEnd - tStart);
        if (rayLen <= 0.001) discard;

        float shellThick = uAtmoRadius - uPlanetRadius;
        float stepSize = rayLen / 6.0;
        vec3 scatter = vec3(0.0);

        for (int i = 0; i < 6; i++) {
          float t = tStart + (float(i) + 0.5) * stepSize;
          vec3 samplePos = ro + rd * t;
          float h = max(0.0, length(samplePos) - uPlanetRadius) / max(0.01, shellThick);
          // Exponential height density falloff
          float density = exp(-h * 4.2) * (1.0 - h);
          // Sunlit side weighting (clean dark night limb, vivid sunlit horizon!)
          float sunLit = smoothstep(-0.22, 0.65, dot(normalize(samplePos), sunDir));
          scatter += uAtmosphereColor * density * sunLit * stepSize;
        }

        float phase = 0.75 + 0.25 * pow(max(dot(rd, sunDir), 0.0), 4.0);
        vec3 finalCol = scatter * phase * uIntensity * 0.55;
        float alpha = clamp(length(finalCol), 0.0, 0.72) * (1.0 - uUnderwaterBlend);

        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 6;
  return mesh;
}

/**
 * Real visible 3D Sun (with radiant glow corona), cratered 3D Moon,
 * plus a distant ringed Saturn-like planet & faint orbital satellite rings so space feels alive and rich!
 */
function buildCelestialBodies(defaultPreset) {
  const group = new THREE.Group();

  // 1. Radiant 3D Sun + soft corona sprite
  const sunGroup = new THREE.Group();
  const sunCore = new THREE.Mesh(
    new THREE.SphereGeometry(4.2, 24, 18),
    new THREE.MeshBasicMaterial({ color: 0xfff8dc }),
  );
  sunGroup.add(sunCore);

  const coronaCanvas = document.createElement("canvas");
  coronaCanvas.width = 128;
  coronaCanvas.height = 128;
  const cCtx = coronaCanvas.getContext("2d");
  const grad = cCtx.createRadialGradient(64, 64, 6, 64, 64, 64);
  grad.addColorStop(0, "rgba(255, 250, 220, 0.95)");
  grad.addColorStop(0.28, "rgba(255, 218, 130, 0.55)");
  grad.addColorStop(0.62, "rgba(255, 175, 85, 0.16)");
  grad.addColorStop(1, "rgba(255, 150, 60, 0.0)");
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, 128, 128);
  const coronaTex = new THREE.CanvasTexture(coronaCanvas);
  const sunCorona = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: coronaTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  sunCorona.scale.set(22, 22, 1);
  sunGroup.add(sunCorona);
  group.add(sunGroup);

  // 2. Sculpted 3D Cratered Moon (with procedural silver-gray lunar mare texture)
  const moonCanvas = document.createElement("canvas");
  moonCanvas.width = 256;
  moonCanvas.height = 128;
  const mCtx = moonCanvas.getContext("2d");
  mCtx.fillStyle = "#d8dee8";
  mCtx.fillRect(0, 0, 256, 128);
  const rng = createRandom(31415);
  for (let i = 0; i < 55; i += 1) {
    const cx = rng() * 256;
    const cy = rng() * 128;
    const cr = 3 + rng() * 16;
    mCtx.fillStyle = i < 16 ? "rgba(130, 142, 160, 0.42)" : "rgba(165, 174, 188, 0.35)";
    mCtx.beginPath();
    mCtx.arc(cx, cy, cr, 0, Math.PI * 2);
    mCtx.fill();
  }
  const moonTex = new THREE.CanvasTexture(moonCanvas);
  moonTex.colorSpace = THREE.SRGBColorSpace;

  const moonGroup = new THREE.Group();
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.35, 24, 18),
    new THREE.MeshStandardMaterial({
      map: moonTex,
      roughness: 0.9,
      metalness: 0.0,
      emissive: new THREE.Color(0x88a2c8),
      emissiveIntensity: 0.32,
    }),
  );
  moonGroup.add(moonMesh);

  const moonHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: coronaTex,
      color: 0xaad2ff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  moonHalo.scale.set(10.5, 10.5, 1);
  moonGroup.add(moonHalo);
  group.add(moonGroup);

  // 3. Distant Ringed Planet in deep space so the cosmic backdrop feels rich and scenic
  const ringedPlanet = new THREE.Group();
  const planetBody = new THREE.Mesh(
    new THREE.SphereGeometry(3.4, 20, 16),
    new THREE.MeshStandardMaterial({
      color: 0xdab98d,
      roughness: 0.82,
      emissive: new THREE.Color(0x4a3828),
      emissiveIntensity: 0.35,
    }),
  );
  ringedPlanet.add(planetBody);

  const ringMesh = new THREE.Mesh(
    new THREE.RingGeometry(4.6, 7.6, 40),
    new THREE.MeshBasicMaterial({
      color: 0xe6cfa8,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ringMesh.rotation.x = Math.PI * 0.42;
  ringMesh.rotation.y = 0.25;
  ringedPlanet.add(ringMesh);
  ringedPlanet.position.set(-56, 26, -54);
  group.add(ringedPlanet);

  // 4. Tiny orbital space station / satellite slowly circling the Earth
  const satelliteGroup = new THREE.Group();
  const satCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.22, 0.48),
    new THREE.MeshStandardMaterial({ color: 0xe6eef6, metalness: 0.6, roughness: 0.3 }),
  );
  const satPanel = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 0.04, 0.34),
    new THREE.MeshStandardMaterial({
      color: 0x2b6ec8,
      emissive: new THREE.Color(0x143e82),
      emissiveIntensity: 0.45,
      metalness: 0.5,
      roughness: 0.25,
    }),
  );
  satelliteGroup.add(satCore, satPanel);
  group.add(satelliteGroup);

  const targetSunPos = defaultPreset.sunDirection.clone().multiplyScalar(68);
  const targetMoonPos = defaultPreset.moonDirection.clone().multiplyScalar(56);
  sunGroup.position.copy(targetSunPos);
  moonGroup.position.copy(targetMoonPos);

  return {
    group,

    applyPreset(preset) {
      targetSunPos.copy(preset.sunDirection).multiplyScalar(68);
      targetMoonPos.copy(preset.moonDirection).multiplyScalar(56);
      moonMesh.material.emissiveIntensity = preset.isNight ? 0.52 : 0.25;
      moonHalo.material.opacity = preset.isNight ? 0.62 : 0.32;
    },

    update(time, underwaterBlend, sunDir, moonDir) {
      group.visible = underwaterBlend < 0.7;
      if (sunDir) {
        sunGroup.position.copy(sunDir).multiplyScalar(68);
      } else {
        sunGroup.position.lerp(targetSunPos, 0.08);
      }
      if (moonDir) {
        moonGroup.position.copy(moonDir).multiplyScalar(56);
      } else {
        moonGroup.position.lerp(targetMoonPos, 0.08);
      }
      moonMesh.rotation.y = time * 0.06;

      // Orbit miniature satellite gently above atmosphere
      const satAngle = time * 0.16;
      const satR = 18.2;
      satelliteGroup.position.set(
        Math.cos(satAngle) * satR,
        Math.sin(satAngle * 1.1) * 7.5,
        Math.sin(satAngle) * satR,
      );
      satelliteGroup.lookAt(0, 0, 0);
    },
  };
}

function buildSpaceBackdrop() {
  const group = new THREE.Group();
  const random = createRandom(99173);

  const nebulaUniforms = {
    uFade: { value: 1 },
  };
  const nebulaGeo = new THREE.SphereGeometry(145, 32, 24);
  const nebulaMat = new THREE.ShaderMaterial({
    uniforms: nebulaUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        vec3 galNormal = normalize(vec3(0.30, 0.86, -0.40));
        float planeDist = abs(dot(d, galNormal));
        float band = exp(-planeDist * planeDist * 11.0);

        // Fast analytic nebula clouds (zero expensive 3D loops!)
        float w1 = 0.5 + 0.5 * sin(d.x * 7.0 + cos(d.z * 6.0)) * cos(d.y * 8.0 + d.x * 4.0);
        float w2 = 0.5 + 0.5 * sin(d.z * 11.0 - d.x * 9.0) * sin(d.y * 9.0 + d.z * 7.0);
        float cloud = w1 * 0.65 + w2 * 0.35;

        vec3 baseSpace = vec3(0.015, 0.025, 0.055);
        vec3 blueNebula = vec3(0.09, 0.19, 0.36);
        vec3 warmDust = vec3(0.24, 0.16, 0.24);

        vec3 milkyWay = mix(blueNebula, warmDust, smoothstep(0.35, 0.85, cloud));
        vec3 col = baseSpace + milkyWay * band * (0.45 + 0.85 * cloud);
        col = mix(vec3(0.04, 0.22, 0.36), col, uFade);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const nebulaDome = new THREE.Mesh(nebulaGeo, nebulaMat);
  nebulaDome.renderOrder = -10;
  group.add(nebulaDome);

  // 3,200 crisp multi-temperature stars
  const starCount = 3200;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  const starColor = new THREE.Color();
  const galNormal = new THREE.Vector3(0.30, 0.86, -0.40).normalize();

  for (let i = 0; i < starCount; i += 1) {
    const u = random() * 2 - 1;
    const theta = random() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    tmpDir.set(s * Math.cos(theta), u, s * Math.sin(theta));

    if (i < starCount * 0.45) {
      const proj = tmpDir.dot(galNormal);
      tmpDir.addScaledVector(galNormal, -proj * (0.62 + random() * 0.28)).normalize();
    }

    const r = 96 + random() * 38;
    positions[i * 3] = tmpDir.x * r;
    positions[i * 3 + 1] = tmpDir.y * r;
    positions[i * 3 + 2] = tmpDir.z * r;

    const temp = random();
    if (temp < 0.25) starColor.setHex(0xb4dcff);
    else if (temp < 0.80) starColor.setHex(0xf4f8ff);
    else starColor.setHex(0xffe4be);

    const brightness = 0.5 + Math.pow(random(), 2.0) * 0.5;
    colors[i * 3] = starColor.r * brightness;
    colors[i * 3 + 1] = starColor.g * brightness;
    colors[i * 3 + 2] = starColor.b * brightness;
    sizes[i] = 1.0 + Math.pow(random(), 3.0) * 2.9;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  starGeo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

  const starUniforms = { uTime: { value: 0 }, uOpacity: { value: 1 } };
  const starMat = new THREE.ShaderMaterial({
    uniforms: starUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute vec3 color;
      varying vec3 vColor;
      varying float vTwinkle;
      uniform float uTime;

      void main() {
        vColor = color;
        vTwinkle = 0.8 + 0.2 * sin(uTime * 1.9 + position.x * 0.21 + position.y * 0.37);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (185.0 / max(1.0, -mvPosition.z));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTwinkle;
      uniform float uOpacity;

      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float core = smoothstep(0.5, 0.04, d);
        gl_FragColor = vec4(vColor * vTwinkle, core * uOpacity);
      }
    `,
  });

  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -9;
  group.add(stars);

  return {
    group,
    update(time, underwaterBlend) {
      nebulaUniforms.uFade.value = 1 - underwaterBlend;
      starUniforms.uTime.value = time;
      starUniforms.uOpacity.value = 1 - underwaterBlend;
    },
  };
}

function buildUnderwaterMarineSnow() {
  const count = 260;
  const random = createRandom(7731);
  const positions = new Float32Array(count * 3);

  for (let i = 0; i < count; i += 1) {
    const u = random() * 2 - 1;
    const theta = random() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    tmpDir.set(s * Math.cos(theta), u, s * Math.sin(theta));
    const crustR = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
    const r = THREE.MathUtils.lerp(
      Math.min(crustR + 0.5, planetConfig.seaRadius - 0.5),
      planetConfig.seaRadius - 0.35,
      random(),
    );
    positions[i * 3] = tmpDir.x * r;
    positions[i * 3 + 1] = tmpDir.y * r;
    positions[i * 3 + 2] = tmpDir.z * r;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));

  const uniforms = { uTime: { value: 0 }, uOpacity: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      void main() {
        vec3 p = position;
        p += normalize(position) * sin(uTime * 0.9 + p.x * 1.4 + p.z * 1.1) * 0.1;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(22.0 / max(1.0, -mvPos.z), 1.2, 4.5);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(0.70, 0.96, 1.0, glow * uOpacity);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.renderOrder = 4;

  return {
    points,
    update(time, underwaterBlend) {
      uniforms.uTime.value = time;
      uniforms.uOpacity.value = 0.06 + underwaterBlend * 0.38;
    },
  };
}
