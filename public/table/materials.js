// Shaders. Everything here reads the same shared uniforms, so one season change recolours the world.
import * as THREE from 'three';
import { mulberry } from '/shared/world.js';
import { HALF, RES } from './land.js';

export const U = {
  uTime: { value: 0 },
  uSeason: { value: new THREE.Vector4(1, 0, 0, 0) }, // spring, summer, autumn, winter
  uOwner: { value: Array.from({ length: 20 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uFocus: { value: -1 },
  tN: { value: noiseTexture() },
};

// Noise is baked into one repeating texture. Looking it up is many times faster than computing it,
// and mipmaps stop it from shimmering when the camera is far away.
function noiseTexture() {
  const S = 512, r = mulberry(4242), data = new Uint16Array(S * S * 2), layers = [];
  for (let o = 0; o < 4; o++) { const n = 32 << o, g = new Float32Array(n * n); for (let i = 0; i < n * n; i++) g[i] = r(); layers.push({ n, g }); }
  const at = ({ n, g }, x, y) => {
    const u = (x / S) * n, v = (y / S) * n, i = Math.floor(u), j = Math.floor(v), f = (t) => t * t * t * (t * (t * 6 - 15) + 10), a = f(u - i), b = f(v - j), i1 = (i + 1) % n, j1 = (j + 1) % n;
    return (g[j * n + i] * (1 - a) + g[j * n + i1] * a) * (1 - b) + (g[j1 * n + i] * (1 - a) + g[j1 * n + i1] * a) * b;
  };
  const H = THREE.DataUtils.toHalfFloat;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = (y * S + x) * 2, a = at(layers[0], x, y);
    data[k] = H(a); data[k + 1] = H(a * 0.5 + at(layers[1], x, y) * 0.27 + at(layers[2], x, y) * 0.15 + at(layers[3], x, y) * 0.08);
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const NOISE = /* glsl */`
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p){ return texture2D(tN,p/32.).r; }
float fbm(vec2 p){ return texture2D(tN,p/32.).g; }
float cloudShade(vec2 p,float t){ return mix(1.,.62,smoothstep(.54,.72,vn(p*.028+vec2(t*.012,t*.005))*.7+vn(p*.07+vec2(t*.016,0.))*.3)); }
`;
const HEAD = `uniform sampler2D tN; uniform float uTime; uniform vec4 uSeason; varying vec3 vW;\n${NOISE}`;

// Adds our code to a standard material, keeping real lights and shadows.
function patch(mat, { vertex = '', vertexHead = '', head = '', color = '', rough = '', normal = '', uniforms = {}, key }) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; uniform vec4 uSeason; varying vec3 vW; varying vec3 vWN;\n${vertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}\n{ vec4 w=vec4(transformed,1.); vec3 wn=objectNormal;
      #ifdef USE_INSTANCING
        w=instanceMatrix*w; wn=mat3(instanceMatrix)*wn;
      #endif
      vW=(modelMatrix*w).xyz; vWN=normalize(mat3(modelMatrix)*wn); }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}\nvarying vec3 vWN;\n${head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

export function landMaterial(land) {
  const tex = (d, r, f, linear) => { const t = new THREE.DataTexture(d, r, r, f); t.minFilter = t.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter; t.needsUpdate = true; return t; };
  const uniforms = {
    tA: { value: tex(land.mapA, land.R, THREE.RGBAFormat, true) },
    tB: { value: tex(land.mapB, land.R, THREE.RGBAFormat, true) },
    tId: { value: tex(land.ids, land.I, THREE.RedFormat, false) },
  };
  uniforms.tId.value.unpackAlignment = 1;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.35 });
  mat.userData.tB = uniforms.tB.value; // changes when villages burn
  return patch(mat, {
    key: 'land', uniforms,
    head: /* glsl */`
      uniform sampler2D tA,tB,tId; uniform vec4 uOwner[20]; uniform float uFocus;
      float gRiver;
      int idAt(vec2 c){ return int(texelFetch(tId,ivec2(clamp(c,0.,2047.)),0).r*255.+.5); }
      vec4 own(vec2 c){ return uOwner[idAt(c)]; }
      // Blends nine neighbours, so that the texels of the id map leave no steps along a border.
      vec4 ownSoft(vec2 p){ vec2 b=floor(p+.5), f=p-b; vec2 w0=.5*(.5-f)*(.5-f), w1=.75-f*f, w2=.5*(.5+f)*(.5+f);
        return w0.y*(w0.x*own(b+vec2(-1,-1))+w1.x*own(b+vec2(0,-1))+w2.x*own(b+vec2(1,-1)))
          +w1.y*(w0.x*own(b+vec2(-1,0))+w1.x*own(b)+w2.x*own(b+vec2(1,0)))
          +w2.y*(w0.x*own(b+vec2(-1,1))+w1.x*own(b+vec2(0,1))+w2.x*own(b+vec2(1,1))); }
    `,
    color: /* glsl */`
      vec2 uv0=(vW.xz+${HALF.toFixed(1)})/${(2 * HALF).toFixed(1)};
      vec4 A=texture2D(tA,uv0*${((RES - 1) / RES).toFixed(6)}+${(0.5 / RES).toFixed(6)}), B=texture2D(tB,uv0*${((RES - 1) / RES).toFixed(6)}+${(0.5 / RES).toFixed(6)});
      A.b*=smoothstep(.35,.9,B.a); // fields that burned are gone
      float n1=fbm(vW.xz*.55), n2=vn(vW.xz*.11), n3=vn(vW.xz*4.5), up=vWN.y, y=vW.y;
      // Grass through the year
      vec3 lush=uSeason.x*vec3(.098,.138,.038)+uSeason.y*vec3(.092,.118,.032)+uSeason.z*vec3(.185,.125,.040)+uSeason.w*vec3(.20,.175,.105);
      vec3 pale=uSeason.x*vec3(.175,.185,.072)+uSeason.y*vec3(.215,.180,.075)+uSeason.z*vec3(.27,.175,.065)+uSeason.w*vec3(.27,.23,.15);
      vec3 col=mix(lush,pale,clamp(B.b*.85+(n2-.5)*.7+(n1-.5)*.6,0.,1.));
      col*=.82+n3*.2+n1*.2;
      // Forest floor
      col=mix(col,vec3(.05,.062,.026)*(1.+uSeason.z*1.2),A.g*.72);
      // Fields: patchwork of strips
      { vec2 p=vW.xz*.62; p+=vec2(vn(p*.6),vn(p*.6+9.))*.55; vec2 c=floor(p),f=fract(p); float a=h21(c)*3.14; vec2 d=vec2(cos(a),sin(a));
        float row=.5+.5*sin(dot(vW.xz,d)*19.); float k=h21(c+4.);
        vec3 ripe=uSeason.x*vec3(.13,.185,.05)+uSeason.y*vec3(.38,.275,.085)+uSeason.z*vec3(.40,.265,.075)+uSeason.w*vec3(.19,.135,.08);
        vec3 crop=k<.45?ripe:k<.75?mix(ripe,vec3(.15,.10,.055),.8):mix(ripe,lush*1.25,.7);
        crop*=.78+row*.3; float hedge=smoothstep(.0,.07,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));
        crop=mix(vec3(.05,.075,.025),crop,hedge); col=mix(col,crop,smoothstep(.35,.55,A.b)*smoothstep(.80,.93,up)*.94); }
      // Rock on the slopes, sand by the sea
      float st=1.-up; float strata=vn(vec2(y*3.2+n1*2.,n2*3.));
      vec3 rock=mix(vec3(.115,.108,.105),vec3(.27,.245,.22),strata*.6+n1*.45);
      float rk=smoothstep(.16,.34,st+(n1-.5)*.16+max(0.,y-4.)*.03); col=mix(col,rock,rk);
      float sand=1.-smoothstep(.35,1.05,y+(n1-.5)*.6); col=mix(col,vec3(.42,.335,.205)*(.85+n1*.3),sand*(1.-rk));
      if(y<.12) col*=mix(vec3(.45,.62,.6),vec3(1.),smoothstep(-1.6,.12,y));
      // Roads
      col=mix(col,vec3(.31,.235,.15)*(.8+n3*.35),smoothstep(.12,.6,B.g)*step(.1,y)*.88);
      // Burned ground
      col=mix(col,mix(vec3(.018,.016,.015),vec3(.075,.066,.06),n1*n3*1.6),(1.-B.a)*.93);
      // Snow
      float line=dot(uSeason,vec4(5.4,7.2,6.2,.2));
      float snow=smoothstep(line-1.2,line+1.6,y+(n1-.5)*2.6+uSeason.w*(n2-.3)*3.)*smoothstep(.45,.2,st+(n1-.5)*.12);
      snow=max(snow,uSeason.w*smoothstep(.36,.12,st)*smoothstep(.2,.9,y)*(.66+n1*.4)); snow*=1.-smoothstep(.12,.6,B.g)*.55;
      col=mix(col,vec3(.72,.77,.86),clamp(snow,0.,1.)*.93);
      // Rivers
      gRiver=smoothstep(.3,.52,A.r)*smoothstep(-.05,.14,y);
      float bank=smoothstep(.06,.3,A.r)*(1.-gRiver); col=mix(col,col*.55,bank*.8);
      vec3 rw=mix(vec3(.03,.098,.115),vec3(.075,.17,.17),smoothstep(.95,.4,A.r)); rw=mix(rw,vec3(.45,.55,.63),uSeason.w*.7*(.6+n1*.5));
      col=mix(col,rw,gRiver);
      col*=mix(1.,B.r,.92);
      // Ownership painted along the borders

      { vec2 ip=uv0*2047.; int id=idAt(floor(ip+.5)); float d=A.a*8.;
        vec4 o=d<1.?ownSoft(ip):uOwner[id]; o.rgb/=max(o.a,.001); o.a=smoothstep(.3,.7,o.a); float land=smoothstep(.0,.3,y);
        float band=(smoothstep(4.2,.1,d)*.46+.07)*(1.-rk*.45)*mix(.3,1.,B.a); float ln=smoothstep(.46,.26,d);
        vec3 tint=o.rgb*(.55+.75*dot(col,vec3(.33)) *3.);
        col=mix(col,tint,band*o.a*land*(1.-gRiver*.7));
        vec3 lc=mix(vec3(.045,.03,.02),o.rgb*.85,o.a); float dash=step(.42,fract((vW.x+vW.z)*.55));
        // Only between two lands that belong to nobody. Next to a lord his own line is enough.
        if(d<.5 && o.a<.5) dash*=1.-max(max(own(ip+vec2(7,0)).a,own(ip-vec2(7,0)).a),max(own(ip+vec2(0,7)).a,own(ip-vec2(0,7)).a));
        col=mix(col,lc,ln*land*mix(dash*.5,.95,o.a));
        if(uFocus>=0. && abs(float(id)-uFocus)<.5) col*=1.18+.12*sin(uTime*3.); }
      col*=cloudShade(vW.xz,uTime);
      diffuseColor.rgb=col;
    `,
    rough: 'roughnessFactor=mix(roughnessFactor,.16,gRiver); roughnessFactor=mix(roughnessFactor,.55,clamp(uSeason.w*.6,0.,1.)*(1.-gRiver));',
    normal: /* glsl */`
      { vec2 p=vW.xz; float e=.09; float k=gRiver>.5?5.5:3.4; vec2 o=gRiver>.5?vec2(uTime*.5,uTime*.35):vec2(0.);
        float a=fbm(p*k+o),b=fbm((p+vec2(e,0.))*k+o),c=fbm((p+vec2(0.,e))*k+o);
        vec3 bump=vec3(a-b,0.,a-c)*(gRiver>.5?.55:.85); normal=normalize(normal+(viewMatrix*vec4(bump,0.)).xyz); }
    `,
  });
}

export function seaMaterial(land) {
  const h = new Float32Array(land.H);
  const t = new THREE.DataTexture(h, land.R, land.R, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.14, metalness: 0.0, transparent: true, envMapIntensity: 0.85 }), {
    key: 'sea', uniforms: { tH: { value: t } },
    head: 'uniform sampler2D tH; float gFoam;',
    color: /* glsl */`
      vec2 uv0=(vW.xz+${HALF.toFixed(1)})/${(2 * HALF).toFixed(1)}; float dep=-texture2D(tH,uv0).r;
      float n=fbm(vW.xz*.35+uTime*.03);
      vec3 deep=vec3(.008,.040,.058), mid=vec3(.018,.125,.140), shal=vec3(.10,.31,.29);
      vec3 col=mix(shal,mid,smoothstep(.1,1.7,dep+n*.5)); col=mix(col,deep,smoothstep(1.2,5.4,dep+n));
      col=mix(col,col*.75+vec3(.05,.06,.075),uSeason.w*.6);
      float wv=sin(dep*5.2-uTime*1.1+n*7.)*.5+.5;
      gFoam=smoothstep(1.25,.05,dep)*smoothstep(.72,.95,wv*.62+fbm(vW.xz*2.4-uTime*.08)*.62)+smoothstep(.16,.02,dep)*.75;
      gFoam=clamp(gFoam,0.,1.)*smoothstep(-.15,.02,dep);
      col=mix(col,vec3(.78,.84,.83),gFoam*.85);
      col*=mix(1.,cloudShade(vW.xz,uTime),.7);
      diffuseColor.rgb=col; diffuseColor.a=clamp(mix(.35,.97,smoothstep(.0,1.8,dep))+gFoam,0.,1.);
    `,
    rough: 'roughnessFactor=mix(.13,.9,gFoam);',
    normal: /* glsl */`
      { vec2 p=vW.xz; float e=.12,T=uTime;
        #define W(q) (vn((q)*.9+vec2(T*.32,T*.2))*.6+vn((q)*2.1-vec2(T*.4,-T*.23))*.3+vn((q)*4.7+vec2(-T*.6,T*.5))*.13)
        float a=W(p),b=W(p+vec2(e,0.)),c=W(p+vec2(0.,e)); normal=normalize(normal+(viewMatrix*vec4(vec3(a-b,0.,a-c)*1.05,0.)).xyz); }
    `,
  });
}

export function treeMaterial(conifer) {
  return patch(new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true, flatShading: !conifer, envMapIntensity: 0.25 }), {
    key: conifer ? 'fir' : 'oak',
    vertexHead: 'attribute float seed; varying float vS; varying float vLeaf;',
    vertex: `vS=seed; vLeaf=color.g; { vec3 o=vec3(instanceMatrix[3]); float sw=sin(uTime*1.3+o.x*.4+o.z*.3)*.035*position.y; transformed.x+=sw; transformed.z+=sw*.6; ${conifer ? '' : 'float bare=uSeason.w*step(.5,color.g); transformed*=1.-bare*.12;'} }`,
    head: 'varying float vS; varying float vLeaf;',
    color: conifer ? /* glsl */`
      vec3 leaf=mix(vec3(.026,.062,.034),vec3(.052,.098,.040),vS)*(.75+.5*vColor.r);
      vec3 col=mix(vec3(.10,.065,.04),leaf,step(.5,vLeaf));
      float sn=(uSeason.w*.95+smoothstep(4.8,6.8,vW.y)*.6)*smoothstep(.25,.75,vWN.y+(vn(vW.xz*3.)-.5)*.4);
      col=mix(col,vec3(.70,.75,.84),clamp(sn,0.,1.)*step(.5,vLeaf)); col*=cloudShade(vW.xz,uTime); diffuseColor.rgb=col;`
      : /* glsl */`
      vec3 spring=mix(vec3(.050,.088,.022),vec3(.105,.140,.036),vS), summer=mix(vec3(.034,.062,.018),vec3(.070,.098,.026),vS);
      vec3 autumn=vS<.33?vec3(.42,.105,.022):vS<.7?vec3(.50,.235,.032):vec3(.30,.20,.045), winter=vec3(.135,.108,.088);
      if(vS>.965) spring=vec3(.40,.27,.27);
      vec3 leaf=(spring*uSeason.x+summer*uSeason.y+autumn*uSeason.z+winter*uSeason.w)*(.65+.6*vColor.r);
      vec3 col=mix(vec3(.10,.07,.045),leaf,step(.5,vLeaf));
      col=mix(col,vec3(.68,.73,.82),uSeason.w*.75*smoothstep(.35,.85,vWN.y)*step(.5,vLeaf)); col*=cloudShade(vW.xz,uTime); diffuseColor.rgb=col;`,
  });
}

export const stoneMaterial = patch(new THREE.MeshStandardMaterial({ roughness: 0.88, vertexColors: true, envMapIntensity: 0.4 }), {
  key: 'stone',
  color: /* glsl */`
    { float wall=step(abs(vWN.y),.5); vec2 q=vec2(vW.x+vW.z,vW.y); float r=floor(q.y*7.); float bx=fract(q.x*3.4+mod(r,2.)*.5), by=fract(q.y*7.);
      float mortar=1.-smoothstep(0.,.10,min(min(bx,1.-bx)*1.6,min(by,1.-by))); float each=h21(vec2(floor(q.x*3.4+mod(r,2.)*.5),r));
      vec3 c=diffuseColor.rgb; float grey=step(abs(c.r-c.b),.13);
      c*=mix(1.,(.84+each*.28)*(1.-mortar*.28),wall*grey); c*=.86+fbm(vW.xz*2.+vW.y)*.3;
      float sn=uSeason.w*smoothstep(.35,.8,vWN.y+(vn(vW.xz*3.)-.5)*.3); c=mix(c,vec3(.72,.77,.86),sn*.92);
      c*=cloudShade(vW.xz,uTime); diffuseColor.rgb=c; }
  `,
});

export const glowMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.25, 0.4) });

export function flagMaterial(map) {
  return patch(new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.4 }), {
    key: 'flag',
    vertex: 'float fw=uv.x; float ph=float(modelMatrix[3].x)*.7; transformed.z+=sin(uv.x*7.-uTime*5.+ph)*.13*fw; transformed.y+=sin(uv.x*4.-uTime*3.6+ph)*.05*fw-fw*fw*.08;',
  });
}

export function woodMaterial(dark, scale, planks = true) {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.42, envMapIntensity: 0.5 }), {
    key: 'wood' + dark + scale,
    color: /* glsl */`
      { vec2 p=vW.xz*${scale.toFixed(3)}; float plank=${planks?'floor(p.y*.55)':'0.'}; p.x+=h21(vec2(plank,3.))*40.; float g=fbm(vec2(p.x*.16,p.y*3.4+vn(p*.35)*1.6)); float fine=vn(vec2(p.x*.9,p.y*26.));
        vec3 c=mix(vec3(.022,.012,.008),vec3(.100,.056,.031),g*1.15)*(.78+fine*.35)*(.8+h21(vec2(plank,9.))*.4);
        float gap=abs(fract(p.y*.55)-.5); c*=mix(1.,smoothstep(.5,.488,gap)*.8+.2,${planks?'1.':'0.'}); diffuseColor.rgb=c*${dark.toFixed(2)}; }
    `,
    rough: `roughnessFactor=.34+vn(vW.xz*${(scale * 1.7).toFixed(3)})*.3;`,
  });
}
