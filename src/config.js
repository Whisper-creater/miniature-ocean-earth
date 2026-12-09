import { Color, Vector3 } from "three";

export const planetConfig = {
  seaRadius: 14,
  baseCrustRadius: 11.85,
  minSeabedRadius: 10.35,
  maxIslandRadius: 15.35,
  atmosphereRadius: 14.72,
  cloudAltitude: 15.95,
  swimBottomClearance: 0.33,
  swimSurfaceClearance: 0.33,
  defaultOrbitDistance: 42,
};

export const lagoonDirection = new Vector3(-0.23, -0.24, 1).normalize();

export const lightingPresets = [
  {
    label: "晴昼",
    isNight: false,
    sunDirection: new Vector3(0.62, 0.52, 0.58).normalize(),
    moonDirection: new Vector3(-0.72, 0.36, -0.59).normalize(),
    sunColor: new Color(0xfff8e8),
    intensity: 2.1,
    fill: 1.3,
    atmosphereColor: new Color(0x66c6ff),
    atmosphereIntensity: 0.52,
    deepWaterColor: new Color(0x052862),
    shallowWaterColor: new Color(0x1cd8d6),
    underwaterFogColor: new Color(0x0a547d),
    underwaterFogDensity: 0.028,
  },
  {
    label: "月夜",
    isNight: true,
    sunDirection: new Vector3(-0.66, -0.25, -0.71).normalize(),
    moonDirection: new Vector3(0.58, 0.48, 0.66).normalize(),
    sunColor: new Color(0xa0c9ff),
    intensity: 1.25,
    fill: 0.56,
    atmosphereColor: new Color(0x56a5ef),
    atmosphereIntensity: 0.45,
    deepWaterColor: new Color(0x03183d),
    shallowWaterColor: new Color(0x157a9c),
    underwaterFogColor: new Color(0x06294a),
    underwaterFogDensity: 0.036,
  },
];
