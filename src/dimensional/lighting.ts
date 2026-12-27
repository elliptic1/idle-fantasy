import * as T from 'three';
import { GABLE, HIP, DOME } from '../bigworld/structures';
import { Tile, WATER } from '../bigworld/gen';
import { WIN, type Chart } from '../bigworld/stream';
import type { Ground3D } from '../bigworld/ground3d';
import type { Cam } from '../bigworld/view3d';
import { LAMP_H, LAMP_REACH, type Light } from '../bigworld/shadows';
import { anchor, articulate, castFrom, clearOfLamps, surface, type Actor, type Shape, type Spot } from './rig';

export interface Field {
  g: Ground3D;
  chart: Chart;
  cam: Cam;
  h0: number;
  structures: boolean;
  cloud: number;
  rain: number;
  /** How much farther off the look-around has moved the camera (tiles): the light's reach goes along with it. */
  back?: number;
}
interface Frame {
  field?: Field;
  actors: Actor[];
  light: Light;
  clock: number;
  quality: number;
  battle?: boolean;
  /** Where the light comes from after dark: each lantern and staff (the first LAMPS of them; none: the party's middle). */
  lamps?: Spot[];
}
const capacity = 1536;
/** One lantern or staff a hero. Fixed: the shader is built for this many. */
const LAMPS = 4;
function pitchedRoof(ridge: number) {
  const g = new T.BufferGeometry();
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [-0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -ridge, 0.5, 0, ridge, 0.5, 0],
      3,
    ),
  );
  g.setIndex([0, 4, 5, 0, 5, 1, 1, 5, 2, 2, 5, 4, 2, 4, 3, 3, 4, 0, 0, 1, 2, 0, 2, 3]);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}
const geometries = () => ({
  gable: pitchedRoof(0.5),
  hip: pitchedRoof(0.27),
  box: new T.BoxGeometry(),
  round: new T.CylinderGeometry(0.5, 0.5, 1, 8),
  cone: new T.ConeGeometry(0.5, 1, 8),
  oval: new T.SphereGeometry(0.5, 8, 6),
});

// The existing ray marcher supplies pixel albedo, visibility and picking. Render a
// matching 3D mesh for light transport so a cliff, roof or stair can receive a
// shadow even where the original flat sprite projection would slide off it.
export class Lighting {
  private renderer = new T.WebGLRenderer({ alpha: true, antialias: false });
  private scene = new T.Scene();
  private camera = new T.Camera();
  private sun = new T.DirectionalLight();
  private lamps = Array.from({ length: LAMPS }, () => new T.PointLight(0xffbb66, 1, LAMP_REACH));
  private spots: Spot[] = [];
  private receiver = new T.ShadowMaterial({ transparent: false, premultipliedAlpha: true, side: T.DoubleSide });
  // Ground nearer than the march's first sample (ground3d.ts nearStart) is not drawn: its mesh must not
  // shade the pixels in front of it either (Todd 2026-12-20: a dark slab over the mountain beside the
  // party, moving with it).
  private ground = Object.assign(this.receiver.clone(), { defines: { GROUND: '' } });
  private hidden = new T.MeshBasicMaterial({ side: T.DoubleSide });
  private batches = new Map<string, T.InstancedMesh>();
  private geometry = geometries();
  private pose = new T.Object3D();
  private sky = new T.CanvasTexture(document.createElement('canvas'));
  private panels = new T.InstancedMesh(new T.PlaneGeometry(), this.receiver, 24);
  spriteLight?: HTMLCanvasElement;
  private floor = new T.Mesh(new T.PlaneGeometry(40, 40), this.receiver);
  private chunks = new Map<number, T.Mesh>();
  private chartKey = '';
  private uniforms = {
    sky: { value: this.sky },
    detail: { value: 0 },
    battle: { value: 0 },
    lightDir: { value: new T.Vector3() },
    env: { value: new T.Vector4() },
    /** Cloud, rain, and the camera's spot on the land (face tiles). */
    weather: { value: new T.Vector4() },
    /** The camera's right (xy) and forward (zw) on the land, per tile. */
    axes: { value: new T.Vector4() },
    /** Water ripple phases (radians) at the party, wrapped: sin() of a far-off tile's phase differs by GPU. */
    ripple: { value: new T.Vector2() },
    source: { value: new T.Vector3() },
    near: { value: 0 },
  };
  /** The party's spot on the land (face tiles). */
  private party = new T.Vector2();
  private shaderError = false;
  private lastShadow = -Infinity;
  private turn = 0;
  private previousField = false;
  private previousLocal = false;
  private lastMapSize = 0;

  constructor() {
    const r = this.renderer;
    r.setSize(180, 320, false);
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.BasicShadowMap;
    r.debug.onShaderError = () => {
      this.shaderError = true;
    };
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -22, right: 22, bottom: -22, top: 22, near: 0.1, far: 110 });
    this.sun.shadow.camera.updateProjectionMatrix();
    for (const l of this.lamps) {
      l.castShadow = true;
      // Past the lantern's own glass and the fingers round it; the body holding it blocks it.
      l.shadow.camera.near = 0.12;
      l.shadow.mapSize.set(256, 256);
      l.shadow.autoUpdate = false;
    }
    for (const l of [this.sun, ...this.lamps]) {
      l.shadow.camera.layers.enable(1);
      l.shadow.bias = l === this.sun ? -0.0006 : -0.002;
      l.shadow.normalBias = 0.035;
    }
    this.sky.magFilter = this.sky.minFilter = T.NearestFilter;
    this.sky.generateMipmaps = false;
    this.panels.layers.set(2);
    this.panels.receiveShadow = true;
    this.panels.frustumCulled = false;
    this.scene.add(this.panels);
    this.sun.layers.enable(2);
    for (const l of this.lamps) l.layers.enable(2);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.sun, this.sun.target, ...this.lamps, this.floor);
    for (const [name, geo] of Object.entries(this.geometry)) {
      for (const visible of [false, true]) {
        const batch = new T.InstancedMesh(geo, visible ? this.receiver : this.hidden, capacity);
        batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
        batch.castShadow = true;
        batch.receiveShadow = visible;
        batch.frustumCulled = false;
        if (!visible) batch.layers.set(1);
        this.scene.add(batch);
        this.batches.set(name + visible, batch);
      }
    }
    this.receiver.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      const vary = 'varying vec3 site; varying vec3 slope; varying float surfaceType;\n';
      shader.vertexShader =
        vary +
        'uniform vec3 source,lightDir; uniform vec4 env; attribute float terrainKind;\n' +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
        site = worldPosition.xyz;
        if (terrainKind < -.5) {
          // By lamplight, the side we see: a body dims its far side, and stands dark against a light behind it.
          vec3 toward = env.z > .5 ? vec3(0.,0.,1.) : lightDir;
          worldPosition.xyz += toward*.63;
        }
        slope = transformedNormal;
        surfaceType = terrainKind;`,
        );
      shader.fragmentShader =
        vary +
        `uniform vec3 lightDir, source; uniform sampler2D sky; uniform float detail, battle, near;
        uniform vec4 env, weather, axes; uniform vec2 ripple;
        // Ripple crest covered from cycle 0 to u: each cycle's first .164 is crest.
        float crests(float u) { return floor(u)*.164+min(fract(u),.164); }\n` +
        shader.fragmentShader.replace('#include <shadowmask_pars_fragment>', `#include <shadowmask_pars_fragment>
        // How much of the lamplight is blocked here: each lantern and staff counts by how near it is, so
        // ground one light cannot reach is still lit by the others.
        float lampsBlocked() {
          float all = 0., lit = 0.;
          #if NUM_POINT_LIGHT_SHADOWS > 0
          PointLightShadow p;
          float w;
          #pragma unroll_loop_start
          for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
            p = pointLightShadows[ i ];
            w = p.shadowIntensity / (.5+dot(vPointShadowCoord[ i ].xyz,vPointShadowCoord[ i ].xyz));
            all += w;
            lit += w * getPointShadow( pointShadowMap[ i ], p.shadowMapSize, 1., p.shadowBias, p.shadowRadius, vPointShadowCoord[ i ], p.shadowCameraNear, p.shadowCameraFar );
          }
          #pragma unroll_loop_end
          #endif
          return 1.-lit/max(all,1e-5);
        }`).replace(
          'gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );',
          `
        // Terrain under the sun: the ground march already shades slopes, and this mesh only reaches the
        // light's radius, so its own slope shading and self-shadow drew a dark patch on a mountainside
        // that went where the party went (Todd 2026-12-20). It keeps the shadows cast onto it.
        float facetK = 1.;
        #ifdef GROUND
        if (-site.z < near) discard;
        if (env.z < .5) facetK = 0.;
        #endif
        float r = distance(site.xz,source.xz);
        float fade = 1. - smoothstep(env.y*.74,env.y,r);
        float blocked = env.z > .5 ? lampsBlocked() : 1.-getShadowMask();
        // Bodies also catch the light coming back off the lit ground, so their dark side stays readable.
        if (env.z > .5 && surfaceType < -.5) blocked *= .55;
        float shade = blocked * env.x;
        vec3 N = normalize(slope); if (N.y < -.001) N = -N;
        vec3 L = env.z > .5 ? normalize(source-site) : lightDir;
        float facet = floor(clamp(dot(N,L),0.,1.)*3.99)/3.;
        float t = env.w;
        // The spot on the land (face tiles): this mesh is in camera space, which turns with the party, so its x and
        // depth go along the camera's own axes. Added up unturned, cloud shade slid over the ground (Todd 2026-12-23).
        vec2 p = weather.zw + site.x*axes.xy - site.z*axes.zw;
        float cloud = smoothstep(.43,.9,sin(p.x*.26+t*.13)*cos(p.y*.19+t*.08));
        float dark = shade + ((1.-facet)*.105 + weather.y*.045)*facetK + weather.x*cloud*.12;
        // Water ripples: their phase, and how many a pixel and a half spans (px; taken here, outside the branches).
        float ph = site.z*16.+ripple.y+sin(site.x*6.+ripple.x);
        float px = max(fwidth(ph)*1.5/6.2832,.01), calm = 1.-smoothstep(.2,.5,px);
        vec3 tint = vec3(.028,.034,.09);
        if (env.z > .5 && (surfaceType < 1.8 || shade < .01)) {
          // Warm where the lamps reach, cool where they are blocked, by how many of them are.
          float warm = facet*.15*(1.-blocked), cool = dark*blocked;
          dark = warm+cool; tint = (vec3(1.,.46,.105)*warm+tint*cool)/max(dark,1e-4);
        } else if (surfaceType > 1.8) {
          tint = vec3(1.,.18,.015); dark = .23+.065*sin(t*4.+site.x*5.);
        } else if (surfaceType > .8 && shade < .01) {
          // Crests averaged over the ripples in the pixel: a plain on/off test per pixel drew zigzag moire
          // across the middle distance (Todd 2026-12-21). Past half a ripple a pixel: none.
          float c0 = fract(ph/6.2832-.168)-px*.5, c1 = c0+px;
          float crest = calm*.22*(crests(c1)-crests(c0))/px;
          if (detail > .5) {
            vec2 uv = gl_FragCoord.xy/vec2(180.,320.);
            uv.y = clamp(1.24-uv.y+.012*sin(ph)*calm,.52,.95);
            tint = pow(texture2D(sky,uv).rgb,vec3(2.2));
            dark = .24;
          }
          float under = dark*(1.-crest/.22);
          tint = (tint*under+vec3(.52,.84,1.)*crest)/max(under+crest,1e-4); dark = under+crest;
        } else if (facetK > .5 && shade < .01 && facet > .98 && weather.x < .5) {
          tint = vec3(1.,.79,.39); dark = .07;
        }
        // The raised combat stage ends at the treeline. The environment has
        // already been shaded, so only composite the fighters' shadows here.
        if (battle > .5 && surfaceType >= 0.) {
          dark = shade * smoothstep(120.,160.,320.-gl_FragCoord.y);
          tint = vec3(.028,.034,.09);
        }
        gl_FragColor = vec4(tint,clamp(dark*fade,0.,.68));`,
        );
    };
    this.ground.onBeforeCompile = this.receiver.onBeforeCompile;
    for (const geo of [...Object.values(this.geometry), this.floor.geometry, this.panels.geometry])
      geo.setAttribute(
        'terrainKind',
        new T.BufferAttribute(
          new Float32Array(geo.attributes.position.count).fill(geo === this.panels.geometry ? -1 : 0),
          1,
        ),
      );
  }

  private part(
    kind: Shape,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    tilt = 0,
    visible = false,
  ) {
    const batch = this.batches.get(kind + visible)!;
    if (batch.count >= capacity) return;
    const o = this.pose;
    o.position.set(x, y, z);
    o.rotation.set(tilt, yaw, 0, 'YXZ');
    o.scale.set(w, h, d);
    o.updateMatrix();
    batch.setMatrixAt(batch.count++, o.matrix);
  }

  private actor(a: Actor, cam?: Cam) {
    let rig = a.rig ?? { body: 'box' as const, height: 12, width: 14 };
    const p = cam ? anchor(cam, a) : { x: (a.x - 90) / 18, y: 0, z: (a.y - 160) / 18, scale: a.k / 18 };
    const yaw = rig.yaw ?? 0,
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      k = p.scale * rig.height;
    if (rig.body === 'tree' || rig.body === 'rock') {
      const width = rig.width ?? rig.height * 0.65;
      rig = { ...rig, width: clearOfLamps(width * p.scale, p.x, p.z, this.spots) / p.scale };
    }
    articulate(rig, (shape, x, y, z, w, h, d, tilt) =>
      this.part(
        shape,
        p.x + (x * c + z * s) * k,
        p.y + y * k,
        p.z + (z * c - x * s) * k,
        w * k,
        h * k,
        d * k,
        yaw,
        tilt,
      ),
    );
  }

  private clearChunks() {
    for (const mesh of this.chunks.values()) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunks.clear();
  }

  private terrain({ g, chart, cam, h0, structures }: Field, quality: number, radius: number, local: boolean) {
    const key = [chart.face, chart.ai, chart.aj, chart.seed, quality < 2].join('/');
    if (key !== this.chartKey) {
      this.clearChunks();
      this.chartKey = key;
    }
    const pc = g.toChart(cam.dp, 0);
    const sub = quality < 2 ? 2 : 1,
      size = 8,
      n = size * sub;
    const active = new Set<number>();
    for (let by = 0; by < WIN; by += size)
      for (let bx = 0; bx < WIN; bx += size) {
        const mid = g.toCam(bx + 4, by + 4);
        if (
          mid.d < cam.dp - radius - 8 ||
          mid.d < -5 ||
          mid.d > cam.dp + radius + 8 ||
          Math.abs(mid.lat) > Math.min(radius + 7, (mid.d * 90) / cam.f + 10)
        )
          continue;
        const id = by * WIN + bx;
        active.add(id);
        let mesh = this.chunks.get(id);
        if (!mesh) {
          const geo = new T.PlaneGeometry(size, size, n, n);
          const heights = new Float32Array((n + 1) ** 2),
            kinds = new Float32Array(heights.length);
          for (let i = 0; i < heights.length; i++) {
            const x = bx + (i % (n + 1)) / sub,
              y = by + Math.floor(i / (n + 1)) / sub;
            heights[i] = g.altAt(chart, x, y);
            const tile = chart.tiles[Math.min(WIN - 1, Math.floor(y)) * WIN + Math.min(WIN - 1, Math.floor(x))];
            kinds[i] = tile === Tile.Lava ? 2 : WATER[tile] || tile === Tile.River ? 1 : 0;
          }
          geo.setAttribute('terrainKind', new T.BufferAttribute(kinds, 1));
          mesh = new T.Mesh(geo, this.ground);
          const pos = mesh.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++)
            pos.setXYZ(i, (i % (n + 1)) / sub, heights[i], Math.floor(i / (n + 1)) / sub);
          mesh.geometry.computeVertexNormals();
          mesh.matrixAutoUpdate = false;
          mesh.frustumCulled = false;
          mesh.receiveShadow = true;
          this.scene.add(mesh);
          this.chunks.set(id, mesh);
        }
        mesh.visible = true;
        // Ground blocks the party's lights (a ridge darkens what is past it), not the sun: see GROUND.
        mesh.castShadow = local;
        // Move one cached chunk, not every vertex. Approximate the globe drop
        // by its tangent across these eight tiles (under half a pixel nearby).
        const base = g.toCam(bx, by),
          dx = g.toCam(bx + 1, by),
          dy = g.toCam(bx, by + 1);
        const fall = surface(cam, mid.d, 0),
          grad = surface(cam, mid.d + 0.5, 0) - surface(cam, mid.d - 0.5, 0);
        mesh.matrix.set(
          dx.lat - base.lat,
          0,
          dy.lat - base.lat,
          base.lat,
          grad * (dx.d - base.d),
          cam.vz,
          grad * (dy.d - base.d),
          fall - h0 * cam.vz + grad * (base.d - mid.d),
          base.d - dx.d,
          0,
          base.d - dy.d,
          -base.d,
          0,
          0,
          0,
          1,
        );
        mesh.matrixWorldNeedsUpdate = true;
      }
    for (const [id, mesh] of this.chunks)
      if (!active.has(id)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        this.chunks.delete(id);
      }
    // Wrapped at the cloud waves' own lengths: a face tile runs to hundreds of thousands, too coarse for the shader's floats.
    this.uniforms.weather.value.z = (g.camX + chart.ai) % (2 * Math.PI / 0.26);
    this.uniforms.weather.value.w = (g.camY + chart.aj) % (2 * Math.PI / 0.19);
    this.uniforms.axes.value.set(g.rx, g.ry, g.fx, g.fy);
    this.party.set(pc.x + chart.ai, pc.y + chart.aj);
    if (structures)
      for (const { s, ox, oy } of chart.structs)
        for (const e of s.elems) {
          const p = g.toCam(ox + e.cx, oy + e.cy);
          if (Math.abs(p.lat) > radius + 6 || p.d < 1 || p.d > cam.dp + radius + 6) continue;
          const ax = g.toCam(ox + e.cx + e.ax, oy + e.cy + e.ay);
          const yaw = Math.atan2(ax.d - p.d, ax.lat - p.lat),
            y = surface(cam, p.d, e.base - h0);
          const w = 2 * (e.shape ? e.r : e.hl),
            d = 2 * (e.shape ? e.r : e.hw);
          this.part(e.shape ? 'round' : 'box', p.lat, y + (e.z0 + e.h) / 2, -p.d, w, e.h - e.z0, d, yaw, 0, true);   // from its underside: a hanging part casts no curtain
          if (e.rh > 0) {
            const roof = e.roof === GABLE ? 'gable' : e.roof === HIP ? 'hip' : e.roof === DOME ? 'oval' : 'cone';
            this.part(roof, p.lat, y + e.h + e.rh / 2, -p.d, w, e.rh, d, yaw, 0, true);
          }
        }
  }

  draw(ctx: CanvasRenderingContext2D, f: Frame) {
    const { light: l, field, quality } = f,
      cam = field?.cam,
      dp = cam?.dp ?? 0;
    const local = l.kind === 'lamp';
    const radius = local ? LAMP_REACH : field ? [34, 27, 18, 12][quality] : 22;
    if (this.renderer.getContext().isContextLost()) throw Error('WebGL context lost');
    for (const b of this.batches.values()) b.count = 0;
    this.floor.visible = !field;
    const proj = this.camera.projectionMatrix;
    if (field && cam) {
      this.terrain(field, quality, radius, local);
      this.uniforms.near.value = field.g.marchStart;
      this.camera.position.y = cam.h;
      const u = 0.2 / cam.f;
      proj.makePerspective(-90 * u, 90 * u, cam.hy * u, (cam.hy - 320) * u, 0.2, 180);
    } else {
      for (const mesh of this.chunks.values()) mesh.visible = false;
      this.camera.position.y = 0;
      proj.set(0.2, 0, 0, 0, 0, 18 / 160, -18 / 160, 0, 0, -0.035, -0.035, 0, 0, 0, 0, 1);
    }
    this.camera.projectionMatrixInverse.copy(proj).invert();
    const size = [2048, 1024, 512, 512][quality] ?? 512;
    if (this.lastMapSize !== size) {
      this.lastMapSize = size;
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.sun.shadow.mapSize.set(size, size);
    }
    this.sun.visible = !local;
    const dir = this.uniforms.lightDir.value.set(-l.ul * l.len, 1, l.ud * l.len).normalize();
    this.sun.target.position.set(0, 0, -dp - (field ? Math.min(9, radius * 0.25) : 0));
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 54);
    // The lamp's height sets how long the shadows run; up on the airship it still reaches as far along the ground.
    const lampH = l.h ?? LAMP_H;
    const held = !local ? [] : f.lamps?.length ? f.lamps.slice(0, LAMPS) : [{ x: 0, y: lampH, z: -dp }];
    const mx = held.reduce((t, q) => t + q.x, 0) / (held.length || 1), mz = held.reduce((t, q) => t + q.z, 0) / (held.length || 1);
    // Each casts from over its carrier's head (rig.ts LAMP_CAST). On a fight's stage, seen flat, that drew a dark
    // blob round every hero's feet: there they lean in halfway to the party's middle, and the shadows fall outward.
    const PULL = field ? 0 : 0.5;
    this.spots = held.map(q => ({ x: q.x + (mx - q.x) * PULL, y: castFrom(q), z: q.z + (mz - q.z) * PULL }));
    const middle = this.uniforms.source.value.set(0, 0, local ? 0 : -(field?.back ?? 0));
    this.lamps.forEach((lamp, i) => {
      const s = this.spots[i];
      lamp.visible = local;
      lamp.distance = Math.hypot(LAMP_REACH, Math.max(lampH - LAMP_H, ...held.map(q => castFrom(q) - q.y + LAMP_H)));
      lamp.shadow.intensity = Number(!!s);
      if (!s) return;
      lamp.position.set(s.x, s.y, s.z);
      middle.addScaledVector(lamp.position, 1 / this.spots.length);
    });
    this.uniforms.env.value.set(l.a, radius, Number(local), f.clock);
    this.uniforms.weather.value.x = field?.cloud ?? 0;
    this.uniforms.weather.value.y = field?.rain ?? 0;
    const w = this.party;
    this.uniforms.ripple.value.set((w.x * 6 + f.clock) % (2 * Math.PI), (w.y * 16 + f.clock * 2.4) % (2 * Math.PI));
    this.uniforms.battle.value = Number(!!f.battle);
    this.uniforms.detail.value = field && quality === 0 ? 1 : 0;
    if (this.uniforms.detail.value) {
      this.sky.image = ctx.canvas;
      this.sky.needsUpdate = true;
    }
    this.panels.count = 0;
    this.spriteLight = undefined;
    for (const a of f.actors) {
      if (quality < 2 && a.rig && ['hero', 'beast', 'winged'].includes(a.rig.body) && this.panels.count < 24) {
        // Sample the light field at the surface facing the key light, beyond
        // the actor's own shadow volume. Alpha clipping happens in sprite.ts.
        const p = cam ? anchor(cam, a) : { x: (a.x - 90) / 18, y: 0, z: (a.y - 160) / 18, scale: a.k / 18 };
        const h = p.scale * a.rig.height;
        const o = this.pose;
        o.position.set(p.x, p.y + h * 0.5, p.z);
        o.rotation.set(0, 0, 0);
        o.scale.set(h, h, 1);
        o.updateMatrix();
        this.panels.setMatrixAt(this.panels.count++, o.matrix);
      }
      // The party blocks its own lights; not a light put at its middle (in town, up on the airship).
      if (local && a.party && !a.rig?.lit) continue;
      if (a.d !== undefined && (a.d < 0.8 || a.d > dp + radius + 2)) continue;
      if (cam && a.d && a.d > dp + 9 && a.rig?.body === 'tree') {
        const p = anchor(cam, a),
          h = p.scale * a.rig.height,
          w = p.scale * (a.rig.width ?? 20);
        this.part('cone', p.x, p.y + h * 0.5, p.z, w, h, w);
      } else this.actor(a, cam);
    }
    for (const b of this.batches.values()) {
      b.visible = b.count > 0;
      if (b.visible) {
        b.instanceMatrix.clearUpdateRanges();
        b.instanceMatrix.addUpdateRange(0, b.count * 16);
        b.instanceMatrix.needsUpdate = true;
      }
    }
    // Refresh the light maps at a lower cadence only on slow devices.
    // The visible mesh and camera projection still update every frame.
    const shadows = this.renderer.shadowMap;
    shadows.autoUpdate = false;
    shadows.needsUpdate =
      quality < 2 ||
      f.clock - this.lastShadow >= 1 / 30 ||
      this.previousLocal !== local ||
      this.previousField !== !!field ||
      f.clock < this.lastShadow ||
      !(local ? this.lamps[0] : this.sun).shadow.map;
    if (shadows.needsUpdate) {
      // Six views a lamp: below full quality, every other lamp each time (their spots hardly move between frames).
      const all = quality < 1 || f.clock < this.lastShadow || !this.previousLocal || this.previousField !== !!field;
      this.turn ^= 1;
      this.lamps.forEach((l, i) => (l.shadow.needsUpdate = local && (!l.shadow.map || (i < this.spots.length && (all || (i & 1) === this.turn)))));
      this.lastShadow = f.clock;
    }
    this.previousField = !!field;
    this.previousLocal = local;
    this.renderer.render(this.scene, this.camera);
    if (this.shaderError) throw Error('3D lighting shader failed');
    ctx.drawImage(this.renderer.domElement, 0, 0, 180, 320);
    if (this.panels.count) {
      this.panels.instanceMatrix.needsUpdate = true;
      this.camera.layers.set(2);
      shadows.needsUpdate = false;
      this.renderer.render(this.scene, this.camera);
      this.camera.layers.set(0);
      this.spriteLight = this.renderer.domElement;
    }
  }

  dispose() {
    this.clearChunks();
    for (const b of this.batches.values()) b.dispose();
    for (const g of Object.values(this.geometry)) g.dispose();
    this.floor.geometry.dispose();
    this.sky.dispose();
    this.panels.dispose();
    this.panels.geometry.dispose();
    this.hidden.dispose();
    this.receiver.dispose();
    this.ground.dispose();
    this.sun.shadow.dispose();
    for (const l of this.lamps) l.shadow.dispose();
    if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss();
    this.renderer.dispose();
  }
}
