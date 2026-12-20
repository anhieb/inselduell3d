import * as T from 'three';

// Die Textur verwendet direkt das Höhenfeld des Spiels. Vier Zugriffe statt
// linearer Float-Filterung, damit keine zusätzliche WebGL-Erweiterung nötig ist.
export const coastGLSL = /* glsl */ `
 uniform bool uCoast;
 uniform vec4 uFlare;
 uniform highp sampler2D uGround;
 uniform vec2 uExtent;
 uniform vec4 uRings[4];
 uniform int uRingsUsed;

 float bedHeight(vec2 p) {
   vec2 uv=p/uExtent+.5;
   if(any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.))))return -80.;
   ivec2 last=textureSize(uGround,0)-1;
   vec2 grid=uv*vec2(last);
   ivec2 a=min(ivec2(grid),last-1);
   vec2 f=grid-vec2(a);
   return mix(mix(texelFetch(uGround,a,0).r,texelFetch(uGround,a+ivec2(1,0),0).r,f.x),
              mix(texelFetch(uGround,a+ivec2(0,1),0).r,texelFetch(uGround,a+ivec2(1,1),0).r,f.x),f.y);
 }

 float rings(vec2 p,inout vec2 slope){
   float crest=0.;
   for(int i=0;i<4;i++){
     if(i>=uRingsUsed)break;
     vec4 wave=uRings[i];
     vec2 delta=p-wave.xy;
     float r=length(delta);
     float t=wave.z;
     float x=r-(3.4+wave.w)*t+.12*sin(p.x*3.+p.y*2.+t)+.08*sin(p.y*4.-t);
     float fade=(1.-smoothstep(.15,2.4,t))*smoothstep(0.,.09,t);
     float envelope=fade*(1.-smoothstep(0.,2.2,abs(x)));
     slope+=delta/max(.01,r)*.22*cos(5.*x)*envelope;
     crest+=smoothstep(.22,1.,sin(5.*x))*envelope*(.57+.19*sin(p.x*4.+p.y*4.9-t));
   }
   return min(1.,crest);
 }
`;

export const coastColor = /* glsl */ `
 if(uCoast){
   float depth=max(0.,vWorld.y-bedHeight(p));
   float shallow=1.-smoothstep(.25,5.3,depth);
   float illumination=mix(.055,1.,uLight*uLight);
   vec3 surf=vec3(.84,.98,1.)*illumination;
   float foam=0.;
   if(depth<5.4){
     vec2 q=p+g*.93+.17*sin(p.yx*1.93+uTime*.61);
     float drift=sin(q.x*1.52+q.y*2.7+uTime*1.3)+sin(q.y*4.4-q.x*1.1-uTime);
     float front=.26+.085*drift+.085*sin(q.x*.64+uTime*2.);
     foam=1.-smoothstep(.03,front+.16,depth);
     float lace=abs(depth-.52-.12*drift-.13*sin(uTime*2.+q.x));
     foam+=.39*(1.-smoothstep(.012,.13,lace))*smoothstep(-.8,1.3,drift);
     // Eine zweite gebrochene Schaumkante wandert über die Sandbank zum Ufer.
     float swell=depth*4.3+uTime*1.55+.58*drift+.4*sin(q.x*.64);
     float breaker=smoothstep(.76,.99,sin(swell))*smoothstep(.35,.8,depth)*(1.-smoothstep(.9,2.4,depth));
     foam+=breaker*(.18+.09*drift);
     float threads=abs(sin(q.x*3.1+sin(q.y*3.+uTime))+cos(q.y*3.7+.44*uTime));
     float caustic=(1.-smoothstep(.02,.23,threads))*shallow;
     vec3 lagoon=uShallow*vec3(.73,1.46,1.24)*illumination;
     lagoon*=mix(vec3(1.32,1.16,.94),vec3(.69,.94,1.12),smoothstep(.32,3.8,depth));
     col=mix(col,lagoon,.71*shallow*(1.-fres));
     col+=caustic*.059*uLightColor;
     alpha=mix(alpha,.58+.33*fres,shallow);
   }
   // Kurzer, über die Wellen versetzter Lichtschein des vorhandenen Explosionslichts.
   if(uFlare.w>0.){
     vec3 toLight=uFlare.xyz-vWorld;
     float atten=clamp(1.-length(toLight)/24.,0.,1.);
     float glint=pow(max(0.,dot(N,normalize(V+normalize(toLight)))),25.);
     col+=vec3(1.,.38,.085)*atten*atten*uFlare.w*(.14+1.4*glint);
   }
   float froth=clamp(foam+.75*crest,0.,1.);
   col=mix(col,surf,froth);
   alpha=mix(alpha,.96,froth);
 }
`;

export class Coast {
  constructor() {
    this.rings = Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 0));
    this.uniforms = {
      uFlare: { value: new T.Vector4(0, 0, 0, 0) },
      uGround: { value: /** @type {T.DataTexture|null} */ (null) },
      uExtent: { value: new T.Vector2() },
      uRings: { value: this.rings },
      uRingsUsed: { value: 0 },
      uCoast: { value: false },
    };
    this.revision = -1;
  }
  reset() {
    this.uniforms.uRingsUsed.value = 0;
  }
  splash(point, size = 2) {
    if (!this.uniforms.uCoast.value) return;
    const count = this.uniforms.uRingsUsed;
    const next = this.rings.pop();
    if (!next) return;
    this.rings.unshift(next.set(point.x, point.z ?? 0, 0, Math.min(3, size)));
    count.value = Math.min(count.value + 1, this.rings.length);
  }
  sync(terrain, enabled, dt) {
    const u = this.uniforms;
    u.uCoast.value = enabled;
    if (!enabled) {
      this.reset();
      return;
    }
    if (u.uGround.value?.image.data !== terrain.heights) {
      u.uGround.value?.dispose();
      const map = new T.DataTexture(terrain.heights, terrain.vx, terrain.vz, T.RedFormat, T.FloatType);
      map.magFilter = map.minFilter = T.NearestFilter;
      u.uGround.value = map;
      u.uExtent.value.set(terrain.width, terrain.depth);
      this.revision = -1;
    }
    const rev = terrain.geometry.attributes.position.version;
    if (this.revision !== rev && u.uGround.value) {
      u.uGround.value.needsUpdate = true;
      this.revision = rev;
    }
    for (let i = 0; i < u.uRingsUsed.value; i++) this.rings[i].z += dt;
    while (u.uRingsUsed.value && this.rings[u.uRingsUsed.value - 1].z >= 2.4) u.uRingsUsed.value--;
  }
}
