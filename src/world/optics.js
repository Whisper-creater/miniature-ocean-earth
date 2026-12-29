// Scattering in the column of water behind the animals. The vertical
// coordinate is the slope of the viewing ray, not the pixel on the screen.
// Solids and the water surface fade to this same radiance at long range.
export const optics = `
  uniform int uBiome;
  uniform float uAspect;
  vec2 lens(vec3 eye) {
    return (eye.xy / -eye.z + cameraPosition.xy/74.) / 0.75;
  }
  float sunX() {
    return (uBiome == 1 ? -0.32 : uBiome == 0 ? 0.147 : 0.058)*min(uAspect*0.63,1.14);
  }
  vec3 sunColor() {
    return uBiome == 1 ? vec3(1.0,0.51,0.123)
         : uBiome == 2 ? vec3(0.24,0.48,1.) : vec3(0.38,0.92,1.);
  }
  vec3 bank(vec3 p) {
    // Different cross sections for the kelp channel and the night trench.
    // Apply the change to the bottom, rooted plants and polyps together.
    float width=abs(p.x);
    if(uBiome==1) {
      p.x+=1.43*sin(.27*p.z)-.94;
      p.y+=.84*cos(.29*p.z+.21*p.x)*(1.-smoothstep(2.,11.,p.y));
    } else if(uBiome==2) {
      p.y-=4.86*(1.-smoothstep(4.,17.,width));
      p.y+=1.15*sin(.18*p.z-.14*p.x);
    }
    p.x*=uAspect*.5625;
    return p;
  }
  vec3 waterColor(vec2 ray) {
    float h = ray.y + .5;
    float x = ray.x - sunX() - (h-1.)*(uBiome==1 ? -.54 : .43);
    float plume = exp(-x*x*1.92);
    float deep = smoothstep(-0.13,.62,h);
    float high = smoothstep(.37,1.1,h);
    vec3 col;
    if(uBiome == 1) {
      col = mix(vec3(.002,.031,.053),vec3(.002,.19,.22),deep);
      col += plume*(vec3(.017,.107,.091)*deep + vec3(.55,.267,.017)*high);
      col += high*vec3(.016,.06,.054);
    } else if(uBiome==2) {
      col = mix(vec3(.002,.006,.028),vec3(.012,.042,.114),deep);
      col += plume*(vec3(.007,.034,.122)*deep + vec3(.009,.04,.057)*high);
    } else {
      col = mix(vec3(.005,.040,.102),vec3(.0,.202,.514),deep);
      col += vec3(0.,.138,.095)*high;
      col += plume*(vec3(.0,.16,.171)*deep + vec3(.005,.214,.066)*high);
    }
    return col*(.61+.39*exp(-.92*ray.x*ray.x));
  }
`;

// Delay current and turbulence as they move across the reef. Long blades
// flex in the same swell that carries the suspended particles.
export const current = `
  float surge(vec3 p, float t) {
    return -.24 + .69*sin(.91*t+.24*p.x+.26*p.z-.27*p.y)
                 +.35*sin(1.67*t+.56*p.x-.38*p.z-.20*p.y);
  }
`;

// A travelling pressure front in the same focal plane and at the same
// speed as the school. The second channel also excites the night reef.
export const pressure = `
  uniform vec3 uRipple[2], uEddy;
  vec2 waveAt(vec2 p,vec3 wave) {
    if(wave.z>2.)return vec2(0.);
    vec2 v=p-wave.xy;
    float d=length(v);
    float front=d-8.6*wave.z;
    float energy=exp(-.24*front*front)*smoothstep(.0,.18,wave.z)*(1.-smoothstep(1.46,2.,wave.z));
    return vec2(v.x/(.9+d)*(1.-smoothstep(3.,13.,d)),1.)*energy;
  }
  vec2 disturbance(vec3 p) {
    vec2 screen=cameraPosition.xy+(p.xy-cameraPosition.xy)*(24./(24.-p.z));
    vec2 wake=waveAt(screen,uRipple[0])+waveAt(screen,uRipple[1]);
    if(uEddy.z>0.){
      vec2 spin=screen-uEddy.xy;
      float swirl=uEddy.z*exp(-.069*dot(spin,spin));
      wake+=vec2(-.51*spin.y,.48)*swirl;
    }
    return clamp(wake,vec2(-1.),vec2(1.));
  }
`;
