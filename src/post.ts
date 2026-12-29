import * as T from 'three'
import { prefs } from './save'
import { clamp } from './data'
// A short radial exposure keeps the horizon sharp. HUD is a separate layer.
export class Exposure {
  scene = new T.Scene()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  buffer = new T.WebGLRenderTarget(1, 1, { depthBuffer: true })
  shader = new T.ShaderMaterial({
    uniforms: { frame: { value: this.buffer.texture }, amount: { value: 0 } },
    vertexShader: `varying vec2 coord;
   void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `varying vec2 coord;
   uniform sampler2D frame;
   uniform float amount;
   void main(){
    vec2 delta=coord-vec2(.5,.56);
    float extent=smoothstep(.21,.69,length(delta))*amount;
    vec3 sum=vec3(0.);
    for(int i=0;i<7;i++){
     sum+=texture2D(frame,coord-delta*(float(i)-3.)*extent).rgb;
    }
    gl_FragColor=vec4(sum/7.,1.);
    #include <colorspace_fragment>
   }`,
  })
  constructor() {
    this.scene.add(new T.Mesh(new T.PlaneGeometry(2, 2), this.shader))
  }
  draw(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera, speed: number) {
    const strength = prefs.reduce ? 0 : clamp((speed - 8) / 43) * prefs.motion * 0.000119
    if (strength < 0.00001) {
      renderer.render(scene, camera)
      return
    }
    this.shader.uniforms.amount.value = strength
    this.buffer.setSize(renderer.domElement.width, renderer.domElement.height)
    renderer.setRenderTarget(this.buffer)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.render(this.scene, this.camera)
  }
}
