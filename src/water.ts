import * as T from 'three'
import { add, batchSteps, cyl, mat, tau } from './art'
import { rng } from './data'
import type { Course } from './course'
import type { HeightField } from './heightfield'
import { rockGeometry, wilderness } from './biome'

// A fixed waterline intersects the dipped road. The same two-sided surface
// becomes the rippled ceiling once the chase camera goes underneath.
export function waterSurface(id: number) {
  const shader = new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    uniforms: {
      color: { value: new T.Color([0x195258, 0x255a65, 0x456761, 0x233e32, 0x425a69][id]) },
      sky: { value: new T.Color() },
      sun: { value: new T.Vector3() },
      time: { value: 0 },
      light: { value: 1 },
      reflection: { value: null as T.Texture | null },
      reflected: { value: 0 },
      reflectVP: { value: new T.Matrix4() },
      depthAtlas: { value: null as T.DataTexture | null },
      swell: { value: [1, 0.47, 0.58, 0.36, 0.22][id] },
    },
    vertexShader: `varying vec3 world;
    void main(){
      world=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
    fragmentShader: `varying vec3 world;
      uniform vec3 color,sky,sun;
      uniform float time,light,reflected,swell;
      uniform mat4 reflectVP;
      uniform sampler2D reflection,depthAtlas;
      float hash(vec2 s){
        vec3 a=fract(s.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
      }
      float field(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 v=normalize(cameraPosition-world);
        float dist=distance(cameraPosition,world);
        vec2 p=world.xz;
        vec2 wave=p*vec2(.52,1.74)+vec2(.27,-.38)*time;
        float a=field(wave),b=field(wave.yx*.7+vec2(-.24,.18)*time);
        float choppy=field(p*vec2(2.1,7.8)+time*.66+a*1.6)-.5;
        vec2 slope=(vec2(a,b)-.5)*vec2(.31,.24)+vec2(.16,.24)*choppy*(1.-smoothstep(12.,95.,dist));
        vec3 n=normalize(vec3(slope.x*swell,1.,slope.y*swell));
        float fresnel=.047+.953*pow(1.-clamp(abs(dot(v,n)),0.,1.),4.6);
        vec2 uv=(p-vec2(165.,0.))/1660.+.5;
        float depth=clamp(12.-texture2D(depthAtlas,uv).r*16.,0.,12.);
        float edge=1.-smoothstep(.1,1.05,depth+choppy*.31);
        vec3 scatter=mix(color*vec3(1.53,1.32,1.04),color*.69,smoothstep(.3,8.,depth))*light;
        vec4 q=reflectVP*vec4(world,1.);
        vec2 st=q.xy/max(.001,q.w)*.5+.5+slope*vec2(.059,.17)*swell;
        vec2 border=min(st,1.-st);
        float coverage=reflected*smoothstep(0.,.037,min(border.x,border.y));
        vec3 mirror=mix(sky*.68,texture2D(reflection,clamp(st,0.,1.)).rgb,coverage);
        vec3 c=mix(scatter,mirror,.12+.83*fresnel);
        float spec=clamp(dot(reflect(-v,n),sun),0.,1.);
        c+=light*vec3(1.,.84,.65)*(pow(spec,380.)*2.8+pow(spec,44.)*.135);
        c+=edge*(.045+.47*smoothstep(.22,.52,choppy+a*.32))*vec3(.71,.81,.8)*light*swell;
        c=mix(c,sky,smoothstep(270.,790.,dist));
        float opacity=mix(.41,.98,smoothstep(.03,10.,dist))*mix(.62,1.,smoothstep(0.,1.8,depth));
        if(!gl_FrontFacing){
          c=mix(vec3(.009,.086,.105),vec3(.12,.41,.44),.12+.56*a+.19*b+.24*choppy)*light;
          opacity=.91;
        }
        gl_FragColor=vec4(c,opacity);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(2200, 2200), shader)
  mesh.rotation.x = -Math.PI / 2
  mesh.renderOrder = 3
  return mesh
}

export function* terrain(group: T.Group, r: Course, quality: number, compact: boolean, field?: HeightField) {
  const depth = yield* wilderness(group, r, quality, compact, field)
  const reefs = new T.Group(),
    random = rng(659 + r.id)
  const stoneShape = rockGeometry(358)
  const reef = [mat(0x386065), mat(0x34776a), mat(0xa7685c), mat(0x329080)]
  for (let s = 0; s < r.length; s += compact ? 12 : quality ? 3 : 6) {
    if (s % 72 === 0) yield
    const path = r.section(s)?.j.type === 'dive' ? 'dive' : 'main'
    const d = r.lane(s, path),
      p = r.at(s, d)
    if (p.y > -0.6) continue
    for (const sign of [-1, 1]) {
      const q = r.at(s, d + sign * ((path === 'dive' ? 6 : r.width + 3.4) + random() * 3), path)
      const scale = 1 + random() * 2
      const stone = add(reefs, stoneShape, reef[0], q.x, q.y - 1.5, q.z)
      stone.scale.set(scale * 0.76, scale, scale)
      for (let i = 0; i < 4; i++) {
        const h = 1.8 + random() * 2.3
        const blade = cyl(
          reefs,
          reef[1 + Math.floor(random() * 3)],
          q.x + random(),
          q.y + h * 0.34 - 1,
          q.z,
          0.035,
          0.33,
          h,
          5,
        )
        blade.rotation.set(random() * 0.62, random() * tau, random() * 0.9 - 0.45)
      }
    }
  }
  yield* batchSteps(reefs)
  group.add(reefs)
  return depth
}
