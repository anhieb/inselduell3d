const profiles = ['meadow', 'dunes', 'snow', 'lagoon', 'caldera', 'mesa'];
import { BufferAttribute } from 'three';
// Weltfeste 3D-Struktur ohne UV-Nähte. Auch frisch abgetragene Hänge
// erhalten Material aus ihrer neuen Position und Neigung.
const surface = `
varying vec3 vIsland;
varying vec3 vSlope;
varying float vBurn;
uniform float uShore;
uniform int uBiome;

float hillHash(vec3 p) {
  p = fract(p * vec3(0.1031,0.1030,0.0973));
  p += dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float hillNoise(vec3 p, float softness) {
  vec3 i=floor(p), f=fract(p);
  f=mix(f,f*f*(3.0-2.0*f),softness);
  vec3 d=vec3(1.,0.,0.);
  return mix(
    mix(mix(hillHash(i),hillHash(i+d.xyz),f.x),
        mix(hillHash(i+d.yxz),hillHash(i+d.xxy),f.x),f.y),
    mix(mix(hillHash(i+d.yzx),hillHash(i+d.xyx),f.x),
        mix(hillHash(i+d.yxx),hillHash(i+1.),f.x),f.y),f.z);
}
float hillNoise(vec3 p) { return hillNoise(p,1.); }
vec3 islandColor(vec3 p, vec3 base) {
  float broad=hillNoise(p*.36);
  // Schraeges, verzerrtes Raster vermeidet feste Hoehenlinien.
  vec3 q=p+vec3(.36*p.y,-.28*p.x+.19*p.z,-.31*p.y);
  float patches=hillNoise(q*1.55+vec3(broad));
  float grain=hillNoise(q*8.5);
  float grit=(grain-.5)*(1.-smoothstep(.035,.19,length(fwidth(q))));
  // Unregelmaessige Risse mit heller Kante. Feine Details in der Ferne ausblenden.
  float stone=hillNoise(q*vec3(.85,.58,.76)+vec3(.71,-.5,.4)*(broad-.5),.18);
  float vein=stone-.48+.19*(patches-.5);
  float width=.029+.65*fwidth(vein);
  vein+=.028*grit;
  float crack=(1.-smoothstep(0.,width,abs(vein)))*smoothstep(.35,.76,broad);
  float lip=1.-smoothstep(0.,2.*width,abs(vein-1.6*width));
  float relief=.24*(stone-.5)+.15*(patches-.5)
    +(.10*lip-.28*crack)*(1.-smoothstep(.05,.18,width));
  float slope=1.-normalize(vSlope).y;
  // Farben und Ruß der fünf weiteren Landschaften kommen aus dem Höhenfeld.
  float h=p.y-uShore;
  if(uBiome>0){
    float cliff=smoothstep(.15,.43,slope+.13*(patches-.5));
    float detail=.19*(broad-.5)+.12*(patches-.5)+.17*grit;
    if(uBiome==1){
      float phase=p.z*7.+p.x*1.6+broad*4.;
      detail+=.075*sin(phase)*(1.-smoothstep(.65,3.,fwidth(phase)));
    }else if(uBiome==2){
      base*=mix(vec3(.78,.89,1.04),vec3(1.05,1.03,1.),broad);
      detail*=.55;
    }else if(uBiome==3){
      base*=mix(vec3(.68,1.,.92),vec3(1.14,1.05,.78),patches);
    }else if(uBiome==4){
      detail+=.28*(patches-.5);
    }else{
      cliff=max(.52,cliff);
    }
    float damp=1.-smoothstep(.12,1.08,h+.21*(patches-.5));
    return base*(1.+detail+cliff*relief)*(1.-.24*damp);
  }
  float dry=smoothstep(.22,.80,.62*broad+.38*patches+grit*.22);
  vec3 turf=mix(vec3(.068,.31,.063),vec3(.295,.59,.078),dry);
  float mineral=smoothstep(.12,.88,.42*broad+.4*stone+.18*patches);
  vec3 rock=mix(vec3(.175,.088,.054),vec3(.41,.245,.155),mineral);
  rock*=1.+relief+.14*(patches-.5);
  float edge=slope+.115*(broad-.5)+.132*(patches-.5)+.065*grit;
  vec3 soil=mix(vec3(.19,.084,.031),vec3(.37,.174,.075),broad);
  vec3 face=mix(soil,rock,smoothstep(.25,.53,edge));
  vec3 land=mix(turf,face,smoothstep(.16,.35,edge));
  vec3 sand=mix(vec3(.47,.29,.135),vec3(.92,.73,.41),smoothstep(.15,.80,h+.15*patches));
  land=mix(sand,land,smoothstep(.69,1.61,h+.48*(broad-.5)+.24*(patches-.5)+grit*.15));
  float ash=clamp(vBurn+vBurn*(patches-.5)*.24,0.,1.);
  land=mix(land,mix(soil,rock,.54),smoothstep(.01,.38,ash));
  land*=1.-.86*smoothstep(.36,1.,ash);
  land*=.78+.22*smoothstep(.08,.72,h+.2*(patches-.5));
  return land*(.95+.10*patches+.23*grit);
}
`;

/** @param {import('./terrain.js').Terrain} terrain */
export function installMeadow(terrain) {
  const material = terrain.material;
  const heat = material.onBeforeCompile;
  const biome = { value: 0 };
  const level = { value: terrain.waterLevel };
  const burn = new BufferAttribute(terrain.scorch, 1);
  terrain.geometry.setAttribute('scorch', burn);
  let active = false;
  material.customProgramCacheKey = () => (active ? 'meadow-1' : 'original-heat');
  material.onBeforeCompile = (shader, renderer) => {
    heat.call(material, shader, renderer);
    if (!active) return;
    shader.uniforms.uShore = level;
    shader.uniforms.uBiome = biome;
    shader.vertexShader =
      'varying vec3 vIsland; varying vec3 vSlope; varying float vBurn; attribute float scorch;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvIsland=position; vSlope=normal; vBurn=scorch;',
      );
    shader.fragmentShader =
      surface +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec3 meadowTint=islandColor(vIsland,diffuseColor.rgb);
      diffuseColor.rgb=mix(diffuseColor.rgb,meadowTint,smoothstep(-.5,.1,vIsland.y-uShore));`,
      );
  };
  let revision = -1;
  const position = /** @type {BufferAttribute} */ (terrain.geometry.getAttribute('position'));
  return (enabled) => {
    level.value = terrain.waterLevel;
    biome.value = profiles.indexOf(terrain.theme.shape.profile);
    const next = enabled && biome.value >= 0;
    if (next !== active) {
      active = next;
      material.needsUpdate = true;
    }
    if (active && revision !== position.version) {
      revision = position.version;
      burn.needsUpdate = true;
    }
  };
}
