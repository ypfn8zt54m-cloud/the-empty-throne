// The war table: a miniature living world in a dark, candlelit room.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mulberry, makeNoise } from '/shared/world.js';
import { gameTime } from '/clock.js';
import { growLand, HALF } from './land.js';
import { U, landMaterial, seaMaterial, treeMaterial, woodMaterial } from './materials.js';
import * as B from './build.js';

const LIGHT = [ // sun colour, strength, direction, sky, ground
  { sun: 0xffe2b8, k: 3.3, d: [-0.75, 0.72, 0.42], sky: 0x9fb6cc, gr: 0x4a3b26, a: 0.85 },
  { sun: 0xfff0d2, k: 3.8, d: [-0.5, 0.95, 0.35], sky: 0xa8bed0, gr: 0x53462a, a: 0.95 },
  { sun: 0xffc27d, k: 3.5, d: [-0.85, 0.5, 0.3], sky: 0xa79a94, gr: 0x55371c, a: 0.8 },
  { sun: 0xd6e2ff, k: 2.7, d: [-0.7, 0.55, 0.5], sky: 0x8ea6cc, gr: 0x3b3d4a, a: 0.95 },
];
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const NEUTRAL = '#8b8272';
const BLAZE = 60, FALL = 24; // seconds that a village burns, and until the roofs come down

export class WarTable {
  constructor(canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.02;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0705);
    this.scene.fog = new THREE.Fog(0x0b0705, 300, 620);
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.05).texture;
    this.scene.environmentIntensity = 0.42;
    this.camera = new THREE.PerspectiveCamera(30, 1, 1, 1200);
    this.camera.position.set(0, 190, 235);
    const c = (this.controls = new OrbitControls(this.camera, canvas));
    Object.assign(c, { enableDamping: true, dampingFactor: 0.06, minDistance: 16, maxDistance: 330, maxPolarAngle: 1.32, minPolarAngle: 0.12, zoomToCursor: true, rotateSpeed: 0.55, panSpeed: 0.8, zoomSpeed: 0.9, screenSpacePanning: false });
    c.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    this.idle = 0;
    for (const e of ['pointerdown', 'wheel']) canvas.addEventListener(e, () => { this.idle = 0; this.fly = null; }, { passive: true });

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    Object.assign(this.sun.shadow.camera, { left: -112, right: 112, top: 112, bottom: -112, near: 10, far: 420 });
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.12;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x554433, 1);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.room();

    const size = new THREE.Vector2(2, 2);
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 2 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass((this.bloom = new UnrealBloomPass(size, 0.32, 0.6, 1)));
    this.lens = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uPx: { value: new THREE.Vector2() }, uTilt: { value: 1 }, uTime: U.uTime },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      // A shallow depth of field makes the world read as a miniature.
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse; uniform vec2 uPx; uniform float uTilt,uTime; varying vec2 vUv;
        void main(){ float d=smoothstep(.2,.62,abs(vUv.y-.47))*uTilt; vec3 c=vec3(0.); float w=0.;
          for(int i=0;i<10;i++){ float a=float(i)*2.39996, r=sqrt(float(i)/10.); vec2 o=vec2(cos(a),sin(a))*r*d*7.*uPx; vec3 s=min(texture2D(tDiffuse,vUv+o).rgb,vec3(6.)); float k=1.+dot(s,vec3(.3)); c+=s*k; w+=k; }
          c/=w; vec2 q=vUv-.5; c*=mix(1.,.34,smoothstep(.36,.95,length(q*vec2(1.05,1.15))));
          float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.1); c*=mix(vec3(.93,.97,1.07),vec3(1.05,1.0,.93),smoothstep(.02,.5,l));
          gl_FragColor=vec4(c,1.); }`,
    });
    this.composer.addPass(this.lens);
    this.composer.addPass(new OutputPass());

    this.scale = Math.min(window.devicePixelRatio, 1);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.clock = new THREE.Timer();
    this.places = [];
    this.fx = [];
    this.frames = []; this.season = 0; this.seasonMix = [1, 0, 0, 0];
    this.applyLight(LIGHT[0]);
    r.setAnimationLoop(() => this.frame());
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(this.scale); this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.scale); this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.lens.uniforms.uPx.value.set(1 / w, 1 / h);
  }

  room() {
    const table = new THREE.Mesh(new THREE.CircleGeometry(620, 48).rotateX(-Math.PI / 2), woodMaterial(0.62, 0.075));
    table.position.y = -9; table.receiveShadow = true;
    this.scene.add(table);
    // Carved frame
    const wood = woodMaterial(0.95, 0.3, false), brass = new THREE.MeshStandardMaterial({ color: 0xa9782f, metalness: 1, roughness: 0.32 });
    const outer = HALF + 7;
    const shape = new THREE.Shape([[-outer, -outer], [outer, -outer], [outer, outer], [-outer, outer]].map((p) => new THREE.Vector2(...p)));
    const inn = HALF - 0.4;
    shape.holes.push(new THREE.Path([[-inn, -inn], [-inn, inn], [inn, inn], [inn, -inn]].map((p) => new THREE.Vector2(...p))));
    const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 9.2, bevelEnabled: true, bevelSize: 0.8, bevelThickness: 0.8, bevelSegments: 4 }).rotateX(-Math.PI / 2), wood);
    frame.position.y = -8.7; frame.receiveShadow = true;
    this.scene.add(frame);
    for (const [r, h] of [[HALF + 1.3, 0.22], [HALF + 5.6, 0.22]]) for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(2 * r, h, 0.32), brass);
      b.position.set(i === 0 ? 0 : i === 1 ? r : i === 2 ? 0 : -r, 1.36, i === 0 ? -r : i === 1 ? 0 : i === 2 ? r : 0); b.rotation.y = (i % 2) * Math.PI / 2;
      this.scene.add(b);
    }
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.1, 0.9, 8), brass); m.position.set(x * (HALF + 3.4), 1.6, z * (HALF + 3.4)); this.scene.add(m);
      const s = new THREE.Mesh(new THREE.SphereGeometry(1.5, 20, 12), brass); s.position.set(x * (HALF + 3.4), 2.5, z * (HALF + 3.4)); this.scene.add(s);
    }
    // Candles
    this.candles = [];
    const flameMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime },
      vertexShader: 'varying vec2 vUv; uniform float uTime; void main(){ vUv=uv; vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.); float s=1.+sin(uTime*9.+modelMatrix[3].x)*.05; p.xy+=vec2(position.x+sin(uTime*3.+modelMatrix[3].z)*.25*uv.y,position.y*s); gl_Position=projectionMatrix*p; }',
      fragmentShader: 'varying vec2 vUv; void main(){ vec2 p=vec2((vUv.x-.5)*2.,vUv.y); float w=.5*sqrt(max(0.,p.y))*(1.-p.y)*1.9; float f=smoothstep(w,w*.35,abs(p.x))*smoothstep(0.,.12,p.y); vec3 c=mix(vec3(1.2,.35,.05),vec3(3.4,2.2,.9),smoothstep(.0,.75,f)*(1.-p.y*.5)); c=mix(vec3(.15,.25,1.2),c,smoothstep(0.,.22,p.y)); gl_FragColor=vec4(c*f,f); }',
    });
    for (const [x, z, h, lit] of [[-128, -92, 17, 1], [-139, -78, 11, 0], [131, -100, 20, 1], [136, 62, 9, 1], [-133, 84, 13, 0]]) {
      const c = B.candle(h); c.position.set(x, -9, z); this.scene.add(c);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.4).translate(0, 2.4, 0), flameMat); f.position.set(x, -9 + h + 1.4, z); this.scene.add(f);
      if (!lit) continue; // three real lights are plenty
      const l = new THREE.PointLight(0xff9a45, 1, 190, 1.7); l.position.set(x, -9 + h + 6, z); this.scene.add(l);
      this.candles.push({ l, k: 1500 + h * 55, s: x });
    }
    // Coins and a rolled order, left by whoever sat here last
    const rnd = mulberry(7);
    const coin = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.35, 1.35, 0.3, 18), brass, 34), m = new THREE.Matrix4();
    for (let i = 0; i < 34; i++) { const st = i < 20; m.makeRotationY(rnd() * 6); m.setPosition(st ? 122 + rnd() * 0.5 : 112 + rnd() * 22, st ? -8.8 + (i % 10) * 0.31 : -8.8, st ? 92 + Math.floor(i / 10) * 3.4 : 88 + rnd() * 24); coin.setMatrixAt(i, m); }
    this.scene.add(coin);
    const paper = new THREE.MeshStandardMaterial({ color: 0x9c7c4c, roughness: 0.9, side: THREE.DoubleSide });
    const scroll = new THREE.Group();
    const sheet = new THREE.PlaneGeometry(34, 24, 30, 1), sp = sheet.attributes.position;
    for (let i = 0; i < sp.count; i++) { const x = sp.getX(i); sp.setZ(i, 0.15 + Math.max(0, Math.abs(x) - 11) ** 2 * 0.07); }
    sheet.computeVertexNormals();
    scroll.add(new THREE.Mesh(sheet.rotateX(-Math.PI / 2), paper));
    scroll.position.set(-55, -8.9, 128); scroll.rotation.y = 0.25; this.scene.add(scroll);
  }

  applyLight(l) {
    this.sun.color.set(l.sun); this.sun.intensity = l.k; this.sun.position.set(...l.d).multiplyScalar(200);
    this.hemi.color.set(l.sky); this.hemi.groundColor.set(l.gr); this.hemi.intensity = l.a;
    this.renderer.shadowMap.needsUpdate = true;
  }

  async build(pub, world, progress) {
    if (this.world) this.clear();
    this.world = world;
    const land = (this.land = await growLand(this.world, progress));
    progress(0.94, 'Planting the forests'); await new Promise((r) => setTimeout(r));
    this.board = new THREE.Group(); this.scene.add(this.board);

    const seg = 320, geo = new THREE.PlaneGeometry(2 * HALF - 0.6, 2 * HALF - 0.6, seg, seg).rotateX(-Math.PI / 2), p = geo.attributes.position, nrm = geo.attributes.normal;
    const n = new THREE.Vector3(), e = 0.24;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i); p.setY(i, land.height(x, z));
      n.set(land.height(x - e, z) - land.height(x + e, z), 2 * e, land.height(x, z - e) - land.height(x, z + e)).normalize(); nrm.setXYZ(i, n.x, n.y, n.z);
    }
    const skin = landMaterial(land), ground = new THREE.Mesh(geo, skin); this.groundTexture = skin.userData.tB; ground.castShadow = ground.receiveShadow = true;
    this.board.add(ground); this.ground = ground;
    if (land.bridges.length) this.board.add(B.bridges(land.bridges));
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF, 2 * HALF).rotateX(-Math.PI / 2), seaMaterial(land));
    sea.receiveShadow = true; this.board.add(sea);

    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), v = new THREE.Vector3();
    for (const fir of [true, false]) {
      const list = land.trees.filter((t) => t.conifer === fir);
      const g = B.treeGeometry(fir);
      g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(list.map((t) => t.c)), 1));
      const mesh = new THREE.InstancedMesh(g, treeMaterial(fir), list.length);
      list.forEach((t, i) => mesh.setMatrixAt(i, m.compose(v.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.r), s.set(t.s, t.s * (0.9 + t.c * 0.35), t.s))));
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.board.add(mesh);
    }
    this.sky(); this.ships(pub); this.birds();
    this.places = this.world.provinces.map(() => ({ key: '', group: null, smoke: [], mills: [] }));
    this.hamlets = this.world.villages.map(() => ({ key: '', group: null, smoke: [], mills: [], burnt: null }));
    this.smoke = this.makeSmoke(); this.board.add(this.smoke);
    this.fire = this.makeFire(); this.board.add(this.fire.flames, this.fire.smoke);
    this.fishers();
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 6.5, 60, 48, 1, true).translate(0, 34, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uK: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying float vF; void main(){ vUv=uv; vec4 p=modelViewMatrix*vec4(position,1.); vF=abs(dot(normalize(normalMatrix*normal+vec3(1e-5)),normalize(-p.xyz))); gl_Position=projectionMatrix*p; }',
      fragmentShader: 'varying vec2 vUv; varying float vF; uniform float uTime,uK; void main(){ float a=pow(clamp(vF,0.,1.),2.2)*(1.-vUv.y)*.32*uK*(.85+.15*sin(uTime*.8+vUv.x*25.13)); a=clamp(a,0.,.5); gl_FragColor=vec4(vec3(1.,.72,.34)*a,1.); }',
    }));
    const capital = this.world.provinces[0];
    this.beam.position.set(capital.x, 0, capital.z);
    this.board.add(this.beam);
    this.ready = true;
    progress(1, 'Ready');
  }

  clear() {
    this.scene.remove(this.board);
    this.board.traverse((o) => { o.geometry?.dispose?.(); if (o.isInstancedMesh) o.dispose(); });
    this.fx = []; this.battle = null; this.hamlets = []; this.boats = []; this.key = null; // the next land starts afresh
    this.synced = false; this.shipList = null; this.clouds = null; this.world = null; this.ready = false;
  }

  sky() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.45, 'rgba(255,255,255,.38)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    this.puffTex = new THREE.CanvasTexture(c);
    this.clouds = [];
    const rnd = mulberry(this.world.seed ^ 99);
    for (let i = 0; i < 7; i++) {
      const cl = new THREE.Group(), base = 17 + rnd() * 6;
      for (let j = 0; j < 8; j++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.puffTex, transparent: true, opacity: 0.15, depthWrite: false, color: j % 3 ? 0xf5efe6 : 0xc9cbd3 }));
        const k = 6 + rnd() * 8; sp.scale.set(k * 1.6, k * 0.8, 1); sp.position.set((rnd() - 0.5) * 17, (rnd() - 0.5) * 1.6, (rnd() - 0.5) * 8); cl.add(sp);
      }
      cl.position.set((rnd() - 0.5) * 190, base, (rnd() - 0.5) * 180);
      this.board.add(cl); this.clouds.push({ g: cl, v: 0.9 + rnd() * 0.8 });
    }
  }

  ships(pub) {
    this.shipList = [];
    const rnd = mulberry(this.world.seed ^ 5);
    for (let i = 0; i < 7; i++) {
      const s = B.ship(i < pub.players.length ? pub.players[i].color : null);
      s.scale.setScalar(1.5); this.board.add(s);
      this.shipList.push({ s, a: rnd() * 6.28, r: 91 + rnd() * 3, v: (rnd() < 0.5 ? -1 : 1) * (0.0055 + rnd() * 0.004) });
    }
  }

  birds() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.1, -0.42, 0, -0.12, 0, 0, -0.1, 0, 0, 0.1, 0, 0, -0.1, 0.42, 0, -0.12], 3));
    const mat = new THREE.MeshBasicMaterial({ color: 0x17120f, side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => { s.uniforms.uTime = U.uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y+=abs(position.x)*sin(uTime*9.+instanceMatrix[3].x*3.)*.9;'); };
    this.flock = new THREE.InstancedMesh(g, mat, 27); this.flock.frustumCulled = false; this.board.add(this.flock);
  }

  makeSmoke() {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uH: { value: 1 } },
      vertexShader: `attribute vec4 a; varying float vA; varying float vD; uniform float uTime,uH;
        void main(){ float t=fract(a.x+uTime*a.y); vD=a.z; vec3 p=position+vec3(t*t*1.1+sin(t*5.+a.x*30.)*.1,t*(1.7+a.z*3.2),t*.45); float s=(.16+t*(.75+a.z*1.5)); vA=smoothstep(0.,.12,t)*(1.-t);
          vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=s*uH/-m.z; }`,
      fragmentShader: `varying float vA; varying float vD; void main(){ float d=length(gl_PointCoord-.5)*2.; float k=smoothstep(1.,.1,d)*vA; vec3 c=mix(vec3(.42,.40,.39),vec3(.045,.036,.032),vD); gl_FragColor=vec4(c,k*mix(.26,.62,vD)); }`,
    });
    const pts = new THREE.Points(new THREE.BufferGeometry(), mat); pts.frustumCulled = false; return pts;
  }
  refreshSmoke() {
    const pos = [], a = [], rnd = mulberry(3);
    for (const pl of [...this.places, ...this.hamlets]) for (const s of pl.smoke) { const n = s.dark ? 12 : 6; for (let i = 0; i < n; i++) { pos.push(s.x, s.y, s.z); a.push(rnd(), 0.13 + rnd() * 0.08, s.dark || 0, 0); } }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('a', new THREE.Float32BufferAttribute(a, 4));
    this.smoke.geometry.dispose(); this.smoke.geometry = g;
  }

  // Flames, sparks and black smoke. Their age comes from the played time, so a pause or a reload changes nothing.
  makeFire() {
    const uniforms = { uTime: U.uTime, uH: { value: 1 }, uNow: { value: 0 }, uSeasonLen: { value: 300 } };
    const points = (vertexShader, fragmentShader, blending) => {
      const m = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending, uniforms, vertexShader, fragmentShader }));
      m.frustumCulled = false; m.visible = false; return m;
    };
    // a: phase, speed, spark or flame, size. born: when the village was set on fire
    const flames = points(`attribute vec4 a; attribute float born; varying float vA; varying float vT; varying float vS; uniform float uTime,uH,uNow;
      void main(){ float age=uNow-born; float k=smoothstep(0.,5.,age+a.x*4.)*(1.-smoothstep(${FALL.toFixed(1)},${BLAZE.toFixed(1)},age+a.x*14.)); float t=fract(a.x+uTime*a.y); vT=t; vS=a.z;
        vec3 p=position; if(a.z>.5) p+=vec3(sin(t*9.+a.x*40.)*.35+t*.9,t*(2.2+a.x*2.),cos(t*7.+a.x*20.)*.35); else p+=vec3(sin(uTime*7.+a.x*50.)*.05*t+t*.16,t*a.w*1.15,0.);
        vA=k*(a.z>.5?1.-t:smoothstep(0.,.15,t)*(1.-t)); float s=a.z>.5?.06:a.w*(1.-t*.62)*(.35+.65*k);
        vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=k<.01?0.:max(a.z>.5?1.5:0.,s*uH/-m.z); }`,
      `varying float vA; varying float vT; varying float vS; void main(){ vec2 q=(gl_PointCoord-.5)*2.; if(vS<.5) q.x*=1.35+.5*(1.-gl_PointCoord.y); float k=smoothstep(1.,.05,length(q))*vA;
        vec3 c=mix(vec3(2.6,1.35,.34),vec3(1.5,.24,.03),smoothstep(.05,.75,vT)); gl_FragColor=vec4(c*k*(vS>.5?1.6:.85),k); }`, THREE.AdditiveBlending);
    const smoke = points(`attribute vec4 a; attribute float born; varying float vA; uniform float uTime,uH,uNow,uSeasonLen;
      void main(){ float age=uNow-born; float hot=smoothstep(2.,12.,age)*(1.-smoothstep(${(BLAZE - 12).toFixed(1)},${(BLAZE + 25).toFixed(1)},age)); float cold=(1.-smoothstep(.8,1.2,age/uSeasonLen))*smoothstep(${(FALL).toFixed(1)},${(BLAZE + 10).toFixed(1)},age)*step(a.x,.45);
        float t=fract(a.x*7.+uTime*a.y*mix(.7,1.,hot)); vec3 p=position+vec3(t*t*(1.6+hot*2.4)+sin(t*5.+a.x*30.)*.14,t*mix(2.6,a.w,hot),t*(.5+hot*.8)); float s=mix(.14+t*.75,.45+t*2.5,hot);
        vA=smoothstep(0.,.1,t)*(1.-t)*max(hot*.74,cold*.42); vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=vA<.002?0.:s*uH/-m.z; }`,
      'varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(.03,.025,.022),smoothstep(1.,.1,d)*vA); }', THREE.NormalBlending);
    smoke.renderOrder = 1; flames.renderOrder = 2;
    return { flames, smoke, uniforms, riders: [] };
  }

  // A fishing boat on the nearest water, for every fishing village.
  fishers() {
    this.boats = [];
    for (const [i, v] of this.world.villages.entries()) {
      if (v.kind !== 'fishing') continue;
      let best = null;
      for (let j = 0; j < 24; j++) { const a = (j * Math.PI) / 12; for (let r = 4; r < 11; r += 0.5) { const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r; if (this.land.height(x, z) < -0.45) { if (!best || r < best.r) best = { x, z, r, a }; break; } } }
      if (!best) continue;
      const s = B.ship(null); s.scale.setScalar(0.62); s.rotation.y = best.a + i; s.position.set(best.x, 0, best.z);
      this.board.add(s); this.boats.push({ s, ...best, i });
    }
  }

  // Swaps villages for ruins and back. Called for every update, and while something burns.
  syncVillages(pub) {
    const burnt = new Map(pub.provinces.flatMap((v) => (v.burnt ?? []).map((b) => [b.id, b])));
    const now = gameTime() / 1000;
    let changed = false, fires = false;
    this.world.villages.forEach((v, i) => {
      const h = this.hamlets[i], b = burnt.get(i) ?? null, down = b && now - b.at / 1000 >= FALL, key = b ? (down ? 'ruin' : 'fire') : 'home';
      if (h.burnt?.at !== b?.at) { h.burnt = b; fires = true; this.scorch(v, b != null); }
      if (h.key === key) return;
      const same = h.group && h.key !== 'ruin' && key !== 'ruin';
      h.key = key; changed = true;
      if (!same) {
        if (h.group) { this.board.remove(h.group); h.group.traverse((m) => m.geometry?.dispose()); }
        const seed = this.world.seed ^ (i * 6007 + 91), kit = key === 'ruin' ? B.ruins(seed, v) : B.hamlet(seed, v), g = kit.mesh(), y = this.land.height(v.x, v.z);
        g.position.set(v.x, y, v.z);
        h.mills = (kit.mills || []).map((q) => { const s = B.sails(); s.rotation.order = 'YXZ'; s.position.set(q.x, q.y, q.z); s.rotation.y = q.ry; s.scale.setScalar(q.s); g.add(s); return s; });
        h.chimneys = kit.smoke.map((s) => ({ x: v.x + s.x, y: y + s.y, z: v.z + s.z, dark: 0 }));
        this.board.add(g); h.group = g;
      }
      h.smoke = key === 'home' ? h.chimneys : [];
    });
    if (fires) this.kindle(pub);
    return changed;
  }

  // Blackens the ground of a burned village and its fields, or lets it grow again.
  scorch(v, burnt) {
    this.ragged ??= makeNoise(17);
    const { R, mapB } = this.land, scale = (R - 1) / (2 * HALF), u = (v.x + HALF) * scale, w = (v.z + HALF) * scale, reach = 3.2 + v.size * 0.45;
    for (let j = Math.ceil(w - reach * scale); j <= w + reach * scale; j++) for (let i = Math.ceil(u - reach * scale); i <= u + reach * scale; i++) {
      const d = Math.hypot(i - u, j - w) / scale / reach + this.ragged(i * 0.21, j * 0.21) * 0.16, k = (j * R + i) * 4 + 3;
      if (d < 1 && k < mapB.length) mapB[k] = burnt ? Math.min(mapB[k], Math.round(255 * Math.max(0, (d - 0.5) * 2))) : 255;
    }
    this.groundTexture.needsUpdate = true;
  }

  kindle(pub) {
    const f = this.fire, flame = { p: [], a: [], b: [] }, soot = { p: [], a: [], b: [] }, rnd = mulberry(11);
    const put = (o, x, y, z, born, ...a) => { o.p.push(x, y, z); o.a.push(...a); o.b.push(born); };
    for (const r of f.riders) { this.board.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.dispose(); }
    f.riders = [];
    this.world.villages.forEach((v, i) => {
      const b = this.hamlets[i].burnt; if (!b) return;
      const born = b.at / 1000, y = this.land.height(v.x, v.z), wide = 0.9 + v.size * 0.32;
      for (let q = 0; q < 14 + v.size * 5; q++) {
        const a = rnd() * 6.283, r = Math.sqrt(rnd()) * wide, x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r, big = 0.55 + rnd() * 0.75;
        for (let e = 0; e < 5; e++) put(flame, x + (rnd() - 0.5) * 0.22, y + 0.12, z + (rnd() - 0.5) * 0.22, born, rnd(), 0.8 + rnd() * 0.7, 0, big);
        for (let e = 0; e < 3; e++) put(flame, x, y + 0.4, z, born, rnd(), 0.22 + rnd() * 0.3, 1, 0.1);
      }
      for (let q = 0; q < 3 + v.size; q++) {
        const a = rnd() * 6.283, r = rnd() * wide * 0.8;
        for (let e = 0; e < 16; e++) put(soot, v.x + Math.cos(a) * r, y + 0.5, v.z + Math.sin(a) * r, born, rnd(), 0.07 + rnd() * 0.05, 0, 5 + rnd() * 3.5);
      }
      if (gameTime() / 1000 - born < BLAZE + 5 && pub.players[b.by]) {
        this.riderGeo ??= B.riderGeometry(); this.manMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, envMapIntensity: 0.6 });
        const mesh = new THREE.InstancedMesh(this.riderGeo.clone(), this.manMat, 6), c = new THREE.Color(pub.players[b.by].color);
        for (let q = 0; q < 6; q++) mesh.setColorAt(q, c);
        mesh.frustumCulled = false; // no shadow: those are drawn once and would stay behind
        this.board.add(mesh); f.riders.push({ mesh, v, born, wide });
      }
    });
    for (const [o, m] of [[flame, f.flames], [soot, f.smoke]]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('a', new THREE.Float32BufferAttribute(o.a, 4)); g.setAttribute('born', new THREE.Float32BufferAttribute(o.b, 1));
      m.geometry.dispose(); m.geometry = g; m.visible = o.p.length > 0;
    }
  }

  // The raiders circle the fire, and ride off when there is nothing left to do.
  animateRaids(t) {
    const f = this.fire, now = gameTime() / 1000;
    f.uniforms.uNow.value = now; f.uniforms.uSeasonLen.value = (this.pub?.seasonMs ?? 300000) / 1000;
    f.uniforms.uH.value = this.smoke.material.uniforms.uH.value;
    const m = (this.tmpM ??= new THREE.Matrix4()), s = (this.riderScale ??= new THREE.Vector3(1.25, 1.25, 1.25));
    for (const r of f.riders) {
      const age = now - r.born, leave = Math.max(0, age - 38) * 0.62;
      r.mesh.visible = age < 52;
      for (let i = 0; i < 6; i++) {
        const way = i % 3 ? 1 : -1, a = i * 1.047 + way * Math.min(age, 38) * (0.55 + i * 0.03), d = r.wide + 0.9 + (i % 3) * 0.32 + leave;
        const x = r.v.x + Math.cos(a) * d, z = r.v.z + Math.sin(a) * d;
        m.makeRotationY(leave ? -a : -a - (way * Math.PI) / 2); m.scale(s); m.setPosition(x, Math.max(0.1, this.land.height(x, z)) + Math.abs(Math.sin(t * 9 + i)) * 0.07, z);
        r.mesh.setMatrixAt(i, m);
      }
      r.mesh.instanceMatrix.needsUpdate = true;
    }
    // Roofs fall and villages turn to ruins between two updates from the server.
    if (this.hamlets.some((h) => h.key === 'fire' && now - h.burnt.at / 1000 >= FALL) && this.syncVillages(this.pub)) { this.refreshSmoke(); this.renderer.shadowMap.needsUpdate = true; }
  }

  // Face the road to the capital when available, otherwise the first local road.
  gateOf(v) {
    const next = v.adj[0];
    const { a, points } = this.world.roads.find((r) =>
      (r.a === v.id && r.b === next) || (r.b === v.id && r.a === next));
    const step = Math.round(this.land.pad(v));
    const [x, z] = points.at(a === v.id ? step : -1 - step);
    return Math.atan2(z - v.z, x - v.x);
  }

  // Brings the board in line with the public state.
  sync(pub) {
    this.pub = pub;
    const W = this.world.provinces;
    let changed = this.syncVillages(pub);
    pub.provinces.forEach((v, i) => {
      const o = v.owner == null ? null : pub.players[v.owner];
      const liege = o?.liege != null && v.kind === 'home' ? pub.players[o.liege] : null;
      const col = U.uOwner.value[i];
      if (o) { const c = new THREE.Color(o.color); col.set(c.r, c.g, c.b, 1); } else col.set(0, 0, 0, 0);
      const key = [v.owner, v.size, v.walls, v.farms, v.market, v.church, v.workshop, v.smoke, v.siege?.by, liege?.id].join();
      const place = this.places[i];
      if (place.key === key) return;
      place.key = key; changed = true;
      if (place.group) { this.board.remove(place.group); place.group.traverse((m) => { if (m.isMesh && !m.isFlag) m.geometry.dispose(); }); }
      const seed = this.world.seed ^ (i * 7919), gate = this.gateOf(W[i]), color = o?.color ?? NEUTRAL;
      const opt = { ...v, color, gate };
      const kit = v.kind === 'capital' ? B.capital(seed, { ...opt, color: o?.color }) : v.kind === 'home' ? B.castle(seed, opt) : B.village(seed, opt);
      const g = kit.mesh(), y = this.land.height(W[i].x, W[i].z);
      g.position.set(W[i].x, y, W[i].z);
      const scale = v.kind === 'wild' ? 1.12 : v.kind === 'home' ? 1.18 : 1.05; g.scale.setScalar(scale);
      const addFlags = (list, c, e, parent) => { for (const f of list) { const m = B.flag(c, e); m.isFlag = true; m.position.set(f.x, f.y, f.z); m.scale.setScalar(f.s * 1.25); parent.add(m); } };
      if (o) addFlags(kit.flags, o.color, o.emblem, g); else addFlags(kit.flags, '#4b463f', null, g);
      if (liege) { const f = kit.flags[0]; if (f) addFlags([{ ...f, y: f.y - 0.95, s: f.s * 0.8 }], liege.color, liege.emblem, g); }
      place.mills = (kit.mills || []).map((q) => { const s = B.sails(); s.position.set(q.x, q.y, q.z); s.rotation.order = 'YXZ'; s.rotation.y = q.ry; s.scale.setScalar(q.s); g.add(s); return s; });
      const world = (s) => ({ x: W[i].x + s.x * scale, y: y + s.y * scale, z: W[i].z + s.z * scale, dark: s.dark });
      place.smoke = kit.smoke.map(world);
      if (v.smoke) for (let q = 0; q < 4; q++) place.smoke.push(world({ x: Math.cos(q * 2.1 + i) * 2.3, y: 0.4, z: Math.sin(q * 2.1 + i) * 2.3, dark: 0.9 }));
      if (v.siege) {
        const b = pub.players[v.siege.by], a = gate + 0.5, d = v.kind === 'capital' ? 12 : v.kind === 'home' ? 9 : 6.8;
        const cx = W[i].x + Math.cos(a) * d, cz = W[i].z + Math.sin(a) * d, cy = this.land.height(cx, cz);
        const ck = B.camp(seed ^ 1, b.color, a), cm = ck.mesh();
        const holder = new THREE.Group(); holder.add(cm); addFlags(ck.flags, b.color, b.emblem, cm);
        cm.position.set((cx - W[i].x) / scale, (cy - y) / scale, (cz - W[i].z) / scale); cm.scale.setScalar(1.25 / scale); g.add(holder);
        const men = this.soldiers(46, b.color); const rnd = mulberry(seed ^ 2), m = new THREE.Matrix4();
        for (let q = 0; q < 46; q++) { const t = a + (rnd() - 0.5) * 1.5, r = d - 3.1 - rnd() * 0.9, x = W[i].x + Math.cos(t) * r, z = W[i].z + Math.sin(t) * r; m.makeRotationY(-t + Math.PI); m.setPosition((x - W[i].x) / scale, (this.land.height(x, z) - y) / scale, (z - W[i].z) / scale); men.setMatrixAt(q, m); }
        g.add(men);
        for (const s of ck.smoke) place.smoke.push({ x: cx + s.x * 1.25, y: cy + s.y, z: cz + s.z * 1.25, dark: s.dark });
        for (let q = 0; q < 3; q++) place.smoke.push(world({ x: Math.cos(q * 2.6 + 1) * 1.8, y: 1, z: Math.sin(q * 2.6 + 1) * 1.8, dark: 0.85 }));
      }
      this.board.add(g); place.group = g;
    });
    if (changed) { this.refreshSmoke(); this.renderer.shadowMap.needsUpdate = true; }
    this.beamTarget = pub.throne.king != null ? 1 : 0.35;
    if (pub.season !== this.season || !this.synced) { this.season = pub.season; this.light = { t: this.synced ? 0 : 1, from: this.seasonMix.slice() }; this.applyLight(LIGHT[pub.season]); if (!this.synced) { this.seasonMix = [0, 1, 2, 3].map((k) => +(k === pub.season)); U.uSeason.value.fromArray(this.seasonMix); this.light = null; } }
    this.synced = true;
    if (pub.battle && this.battle?.id !== pub.battle.id) this.startBattle(pub.battle);
    if (!pub.battle && this.battle && !this.battle.end) this.battle.end = U.uTime.value;
  }

  soldiers(n, color) {
    this.manGeo ??= B.soldierGeometry(); this.manMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, envMapIntensity: 0.6 });
    const m = new THREE.InstancedMesh(this.manGeo.clone(), this.manMat, n), c = new THREE.Color(color).multiplyScalar(0.95);
    for (let i = 0; i < n; i++) m.setColorAt(i, c);
    m.frustumCulled = false; m.scale.setScalar(1); return m;
  }

  endBattle() { const o = this.battle; if (o) this.board.remove(o.a, o.b, o.arrows, o.flash, ...o.dust); this.battle = null; }
  startBattle({ id, prov, att, def }) {
    this.endBattle();
    const v = this.world.provinces[prov], d = v.kind === 'wild' ? 7.6 : v.kind === 'home' ? 10 : 13;
    // Fight on the flattest dry ground around the town, near the gate if it is just as good.
    let g = this.gateOf(v), least = Infinity;
    for (let j = 0, g0 = g; j < 16; j++) {
      const a = g0 + (j * Math.PI) / 8, ox = v.x + Math.cos(a + 0.5) * d, oz = v.z + Math.sin(a + 0.5) * d; let lo = 99, hi = -99, wet = 0;
      for (let x = -5; x <= 5; x += 2.5) for (let z = -5; z <= 5; z += 2.5) { const y = this.land.height(ox + x, oz + z); lo = Math.min(lo, y); hi = Math.max(hi, y); wet += (y < 0.3) + this.land.sample('river', ox + x, oz + z); }
      const crowd = this.world.villages.some((u) => Math.hypot(u.x - ox, u.z - oz) < 5.5); // do not fight in somebody's kitchen
      const cost = hi - lo + wet * 0.8 + (j ? 0.6 : 0) + crowd * 3; if (cost < least) { least = cost; g = a; }
    }
    const cx = v.x + Math.cos(g + 0.5) * d, cz = v.z + Math.sin(g + 0.5) * d;
    const N = 130, a = this.soldiers(N, this.pub.players[att].color), b = this.soldiers(N, def == null ? NEUTRAL : this.pub.players[def].color);
    a.count = b.count = N;
    const arrows = new THREE.InstancedMesh(new THREE.BoxGeometry(0.018, 0.018, 0.34), new THREE.MeshBasicMaterial({ color: 0x1a120b }), 90); arrows.frustumCulled = false;
    const flash = new THREE.PointLight(0xffa04a, 0, 18, 1.6); flash.position.set(cx, this.land.height(cx, cz) + 2, cz);
    const dust = []; for (let i = 0; i < 16; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.puffTex, color: 0x8c7253, transparent: true, opacity: 0, depthWrite: false })); this.board.add(s); dust.push(s); }
    this.board.add(a, b, arrows, flash);
    const rnd = mulberry(prov + 11), seeds = Array.from({ length: N * 2 }, () => [rnd(), rnd(), rnd()]);
    this.battle = { id, prov, cx, cz, dir: g + 0.5, a, b, arrows, flash, dust, seeds, t0: U.uTime.value, end: null, N };
    this.look(cx, cz, 27, 3.2, 7, 4.2);
  }
  animateBattle(t) {
    const B0 = this.battle; if (!B0) return;
    const { cx, cz, dir, a, b, seeds, N, arrows, dust } = B0, m = (this.tmpM ??= new THREE.Matrix4()), age = t - B0.t0;
    const over = B0.end ? (t - B0.end) / 5 : 0;
    if (over >= 1) { this.endBattle(); return; }
    const ox = Math.cos(dir), oz = Math.sin(dir), px = -oz, pz = ox;
    const gap = 3.6 - 3.1 * Math.min(1, age / 7);
    [a, b].forEach((mesh, side) => {
      const sg = side ? -1 : 1;
      mesh.count = Math.round(N * (1 - over * 0.85));
      for (let i = 0; i < N; i++) {
        const s = seeds[i + side * N], row = Math.floor(i / 22), col = (i % 22) - 10.5, fight = Math.max(0, 1 - gap / 1.6);
        const w = Math.sin(t * (2.2 + s[0] * 2) + s[1] * 20) * 0.32 * fight * (row < 3 ? 1 : 0.3);
        const f = sg * (gap + row * 0.36) + w + (s[0] - 0.5) * 0.24, l = col * 0.36 + (s[1] - 0.5) * 0.25 + w * 0.5;
        const x = cx + ox * f + px * l, z = cz + oz * f + pz * l, hop = Math.abs(Math.sin(t * (5 + s[2] * 2) + s[0] * 9)) * 0.045;
        m.makeRotationY(-dir + (side ? 0 : Math.PI) + (s[2] - 0.5) * 0.5 * (1 + fight * 2)); m.scale(this.manScale ??= new THREE.Vector3(1.4, 1.4, 1.4)); m.setPosition(x, this.land.height(x, z) + hop, z); mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
    const o = (this.tmpO ??= new THREE.Object3D());
    for (let i = 0; i < 90; i++) {
      const s = seeds[i], sg = i % 2 ? 1 : -1, u = (t * 0.55 + s[0] * 3 + Math.floor(i / 30) * 0.33) % 1.9;
      if (u > 1 || over > 0) { o.scale.setScalar(0); } else {
        const at = (q) => { const f = sg * (gap + 2.4) * (1 - 2 * q), l = (s[1] - 0.5) * 7, x = cx + ox * f + px * l, z = cz + oz * f + pz * l; return new THREE.Vector3(x, this.land.height(cx, cz) + 0.3 + Math.sin(q * Math.PI) * 3.2, z); };
        o.scale.setScalar(1); o.position.copy(at(u)); o.lookAt(at(Math.min(1, u + 0.03)));
      }
      o.updateMatrix(); arrows.setMatrixAt(i, o.matrix);
    }
    arrows.instanceMatrix.needsUpdate = true;
    dust.forEach((d, i) => { const u = (t * 0.2 + i / 16) % 1, l = ((i * 0.37) % 1 - 0.5) * 8; d.position.set(cx + px * l + ox * Math.sin(i) * 1.6, this.land.height(cx, cz) + 0.35 + u * 1.7, cz + pz * l + oz * Math.sin(i) * 1.6); d.scale.setScalar(1.6 + u * 3.4); d.material.opacity = Math.sin(u * Math.PI) * 0.34 * Math.min(1, age / 5) * (1 - over); });
    B0.flash.intensity = 22 * (0.6 + 0.4 * Math.sin(t * 13) * Math.sin(t * 7.3)) * (1 - over);
  }

  // drop: aim a little in front, so the subject sits above the caption
  look(x, z, dist = 48, secs = 2.6, hold = 7, drop = dist * 0.09) {
    const to = new THREE.Vector3(x, this.land ? this.land.height(x, z) : 0, z);
    const dir = this.camera.position.clone().sub(this.controls.target); dir.y = 0;
    if (dir.lengthSq() < 1) dir.set(0, 0, 1); dir.normalize();
    // Try turning, then looking down more steeply, and keep the view with the least mountain in the way.
    const up = new THREE.Vector3(0, 1, 0), place = (d, [flat, rise]) => {
      const t1 = to.clone().addScaledVector(d, drop);
      return { t1, p1: t1.clone().addScaledVector(d, dist * flat).addScaledVector(up, dist * rise) };
    };
    const hidden = (d, p1) => {
      let sum = 0;
      for (const s of [-6, 0, 6]) {
        const ax = x - d.z * s, az = z + d.x * s, ay = this.land.height(ax, az) + 1;
        for (let k = 0.05; k <= 1; k += 0.05) sum += Math.max(0, this.land.height(ax + (p1.x - ax) * k, az + (p1.z - az) * k) + 0.5 - (ay + (p1.y - ay) * k));
      }
      return sum;
    };
    let best = null;
    for (const [i, tilt] of [[0.8, 0.6], [0.62, 0.78], [0.42, 0.91]].entries()) for (let j = 0; j < 16; j++) {
      const a = Math.ceil(j / 2) * (j % 2 ? 1 : -1) * (Math.PI / 8), d = dir.clone().applyAxisAngle(up, a), v = place(d, tilt);
      const cost = (this.land ? hidden(d, v.p1) : 0) + Math.abs(a) * 0.3 + i * 1.5;
      if (!best || cost < best.cost) best = { ...v, cost };
    }
    const { t1, p1: pos } = best; to.copy(t1);
    this.fly = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: pos, t1: to, t: 0, secs, hold };
    this.idle = -hold;
  }
  lookProvince(id, dist) { const v = this.world?.provinces[id]; if (v) this.look(v.x, v.z, dist ?? (v.kind === 'capital' ? 66 : v.kind === 'home' ? 48 : 38)); }
  lookVillage(id, dist = 24) { const v = this.world?.villages[id]; if (v) this.look(v.x, v.z, dist, 2.6, 7); }
  pickVillage(cx, cy) {
    const at = this.under(cx, cy); if (!at) return null;
    let best = null, near = 2.6;
    this.world.villages.forEach((v, i) => { const d = Math.hypot(v.x - at.x, v.z - at.z); if (d < near) { near = d; best = i; } });
    return best;
  }
  overview(secs = 3) { this.fly = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: new THREE.Vector3(0, 178, 218), t1: new THREE.Vector3(0, -4, 8), t: 0, secs }; this.idle = 0; }

  project(x, y, z) {
    const v = (this.tmpV ??= new THREE.Vector3()).set(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, on: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
  }
  pick(cx, cy) { const at = this.under(cx, cy); return at && this.land.height(at.x, at.z) > 0.1 ? this.world.locate(at.x, at.z).id : null; }
  // The point on the map under a point on the screen.
  under(cx, cy) {
    if (!this.ground) return null;
    const r = (this.ray ??= new THREE.Raycaster());
    r.setFromCamera(new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1), this.camera);
    // Walk along the ray; far cheaper than testing every triangle.
    const { origin: o, direction: d } = r.ray;
    for (let t = 5; t < 420; t += 0.5) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (Math.abs(x) < HALF && Math.abs(z) < HALF && y <= Math.max(0, this.land.height(x, z))) return { x, z }; }
    return null;
  }

  frame() {
    this.clock.update();
    const dt = Math.min(0.1, this.clock.getDelta()), t = (U.uTime.value += dt);
    this.tune(dt);
    if (this.light) {
      this.light.t = Math.min(1, this.light.t + dt / 3.5); const k = ease(this.light.t);
      this.seasonMix = this.light.from.map((v, i) => v + ((i === this.season) - v) * k); U.uSeason.value.fromArray(this.seasonMix);
      if (this.light.t >= 1) this.light = null;
    }
    for (const c of this.candles) c.l.intensity = c.k * (0.86 + 0.1 * Math.sin(t * 8.3 + c.s) * Math.sin(t * 5.1 + c.s * 2) + 0.06 * Math.sin(t * 17 + c.s));
    if (this.ready) {
      for (const c of this.clouds) { c.g.position.x += c.v * dt; if (c.g.position.x > 118) c.g.position.x = -118; const near = this.camera.position.y < 70 ? 0.25 : 1, edge = Math.min(1, (118 - Math.abs(c.g.position.x)) / 26); c.g.children.forEach((s) => { s.material.opacity += (0.15 * near * edge - s.material.opacity) * dt * 2; }); }
      for (const s of this.shipList) { s.a += s.v * dt; const x = Math.cos(s.a) * s.r, z = Math.sin(s.a) * s.r; s.s.position.set(x, Math.sin(t * 1.3 + s.r) * 0.06, z); s.s.rotation.set(Math.sin(t * 1.1 + s.r) * 0.06, -s.a + (s.v > 0 ? -Math.PI / 2 : Math.PI / 2), Math.sin(t * 0.9 + s.r) * 0.04); }
      const m = (this.tmpM ??= new THREE.Matrix4());
      for (let i = 0; i < 27; i++) { const f = Math.floor(i / 9), a = t * 0.11 * (f % 2 ? -1 : 1) + f * 2.1 + (i % 9) * 0.022, r = 26 + f * 17 + ((i * 7) % 9) * 0.32; m.makeRotationY(-a + (f % 2 ? Math.PI : 0)); m.setPosition(Math.cos(a) * r, 13.5 + f + Math.sin(t + i) * 0.4, Math.sin(a) * r); this.flock.setMatrixAt(i, m); }
      this.flock.instanceMatrix.needsUpdate = true;
      for (const p of [...this.places, ...this.hamlets]) for (const s of p.mills) s.rotation.x = t * 0.8;
      for (const b of this.boats) { b.s.position.y = Math.sin(t * 1.4 + b.i) * 0.05; b.s.rotation.x = Math.sin(t * 1.1 + b.i) * 0.07; b.s.rotation.y = b.a + b.i + Math.sin(t * 0.15 + b.i) * 0.5; }
      const uk = this.beam.material.uniforms.uK; uk.value += ((this.beamTarget ?? 0.3) - uk.value) * dt;
      this.smoke.material.uniforms.uH.value = (window.innerHeight * this.scale) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
      this.animateBattle(t);
      this.animateRaids(t);
    }
    if (this.fly) {
      const f = this.fly; f.t = Math.min(1, f.t + dt / f.secs); const k = ease(f.t);
      this.controls.target.lerpVectors(f.t0, f.t1, k); this.camera.position.lerpVectors(f.p0, f.p1, k);
      this.camera.position.y += Math.sin(k * Math.PI) * 9;
      if (f.t >= 1) this.fly = null;
    } else {
      this.idle += dt;
      this.controls.autoRotate = this.idle > 14; this.controls.autoRotateSpeed = 0.16;
      const T = this.controls.target; T.x = Math.max(-92, Math.min(92, T.x)); T.z = Math.max(-92, Math.min(92, T.z)); T.y = Math.max(-4, Math.min(12, T.y));
      this.controls.update(dt);
      const g = this.land ? this.land.height(this.camera.position.x, this.camera.position.z) + 2.5 : 0; if (this.camera.position.y < g) this.camera.position.y = g;
    }
    this.lens.uniforms.uTilt.value = 0.55 + 0.45 * Math.min(1, 60 / this.camera.position.distanceTo(this.controls.target));
    this.composer.render();
    this.onFrame?.();
  }

  // Keeps things smooth by trading resolution for speed on slower machines.
  tune(dt) {
    if (document.hidden || !this.ready) return;
    this.frames.push(dt); if (this.frames.length < 50) return;
    const avg = this.frames.slice(10).reduce((a, b) => a + b, 0) / 40; this.frames = [];
    this.fps = Math.round(1 / avg);
    const max = Math.min(window.devicePixelRatio, 1.5);
    let s = this.scale;
    if (avg > 1 / 34) s = Math.max(0.65, s * Math.max(0.7, Math.sqrt(1 / 40 / avg))); else if (avg < 1 / 57 && s < max) s = Math.min(max, s * 1.06);
    if (Math.abs(s - this.scale) > 0.02) { this.scale = s; this.resize(); }
  }
}
