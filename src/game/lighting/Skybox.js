import * as THREE from 'three';

const color = (hex) => new THREE.Color(hex);

export class Skybox {
  constructor(scene) {
    this.scene = scene;
    this.timeOfDay = 0.082;
    this.daySpeed = 1 / 1080;
    scene.fog = new THREE.Fog(0xb4e1ff, 30, 80);
    this.sunLight = new THREE.DirectionalLight(0xffedce, 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sunLight.shadow.camera, {
      left: -26,
      right: 26,
      bottom: -26,
      top: 26,
      near: 1,
      far: 140,
    });
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.shadow.bias = -0.0003;
    this.hemi = new THREE.HemisphereLight(0xd1efff, 0xf7cbb2, 1.6);
    scene.add(this.sunLight, this.sunLight.target, this.hemi);
    this.uniforms = {
      horizon: { value: color(0xffffff) },
      zenith: { value: color(0x328af3) },
      sun: { value: new THREE.Vector3() },
      solarRight: { value: new THREE.Vector3(0.86, 0, -0.58).normalize() },
      solarUp: { value: new THREE.Vector3() },
      day: { value: 1 },
    };
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(350, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: this.uniforms,
        vertexShader: `varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec3 ray;
      uniform vec3 horizon,zenith,sun,solarRight,solarUp;
      uniform float day;
      void main(){
        vec3 v=normalize(ray);
        float y=max(v.y,0.);
        vec3 c=mix(horizon,zenith,smoothstep(0.,.69,pow(y,.76)));
        float alignment=dot(v,sun);
        float glow=max(alignment,0.);
        float g2=glow*glow, g4=g2*g2, g8=g4*g4, g12=g8*g4;
        float g16=g8*g8, g32=g16*g16, g64=g32*g32;
        c+=vec3(1.,.59,.22)*(g12*.28+g12*g64*g64*.75);
        vec2 p=abs(vec2(dot(v,solarRight),dot(v,solarUp)));
        float r=max(p.x,p.y);
        if(day<1.&&y>.1){
          vec2 s=floor(v.xz/(y+.25)*160.);
          float star=fract(sin(dot(s,vec2(13.32,51.97)))*48231.);
          if(star>.998)c+=.8*(1.-day);
        }
        if(r<.057)c=alignment>0.?vec3(1.,.99,.76):vec3(.86,.95,1.);
        else if(r<.073)c+=.11;
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
      }),
    );
    // Opaque geometry already fills most of the frame. Let depth rejection
    // skip the sky shader behind it before drawing water and glass.
    this.dome.renderOrder = 20;
    scene.add(this.dome);
    const clouds = new THREE.InstancedMesh(
      new THREE.BoxGeometry(),
      new THREE.MeshBasicMaterial({ fog: false }),
      96,
    );
    const mat = new THREE.Matrix4();
    for (let i = 0; i < 32; i++) {
      const x = Math.sin(i * 71) * 150,
        z = Math.cos(i * 41) * 150;
      for (let j = 0; j < 3; j++)
        clouds.setMatrixAt(
          i * 3 + j,
          mat
            .makeScale(16 + 9 * Math.cos(i + j), 2 + j, 7 + j * 2)
            .setPosition(x + 7 * j, 32 + (i % 5) * 4 + j * 1.3, z + j * 3),
        );
    }
    this.clouds = clouds;
    this.drift = 0;
    scene.add(clouds);
  }
  setTimeOfDay(time) {
    this.timeOfDay = ((time % 1) + 1) % 1;
  }
  get night() {
    return this.timeOfDay > 0.52 || this.timeOfDay < 0.01;
  }
  update(dt, pos, underwater, range = 5, storm = false) {
    this.timeOfDay = (this.timeOfDay + dt * this.daySpeed) % 1;
    const a = this.timeOfDay * 2 * Math.PI;
    const h = Math.sin(a);
    const day = THREE.MathUtils.smoothstep(h, -0.18, 0.28);
    const dusk = 1 - THREE.MathUtils.smoothstep(Math.abs(h), 0.01, 0.46);
    const u = this.uniforms;
    u.day.value = day;
    u.sun.value.set(-0.58 * Math.cos(a), h, -0.86 * Math.cos(a)).normalize();
    // The sun follows a fixed plane. Compute the basis once per frame
    // instead of normalizing a cross product per pixel, even at noon.
    u.solarUp.value.crossVectors(u.solarRight.value, u.sun.value);
    u.horizon.value
      .setHex(0x28325a)
      .lerp(color(0xc2eaff), day)
      .lerp(color(0xffb479), dusk * 0.87);
    u.zenith.value
      .setHex(0x071331)
      .lerp(color(0x348bea), day)
      .lerp(color(0x945d84), dusk * 0.45);
    if (storm) {
      u.horizon.value.lerp(color(0x8aa5b7), day * 0.72);
      u.zenith.value.lerp(color(0x57778e), day * 0.8);
    }
    this.dome.position.copy(pos);
    this.dome.visible = this.clouds.visible = !underwater;
    this.drift = (this.drift + dt * 0.35) % 320;
    this.clouds.position.set(pos.x + Math.sin(this.drift * 0.02) * 24, pos.y, pos.z);
    this.clouds.material.color.copy(u.horizon.value).lerp(color(0xfff9ed), day * 0.89);
    const fog = this.scene.fog;
    fog.color.copy(u.horizon.value);
    fog.near = range * 4.5;
    fog.far = range * (storm ? 11 : 15.2);
    if (underwater) {
      fog.color.setHex(0x11667e);
      fog.near = 1;
      fog.far = 19;
    }
    this.scene.background = fog.color;
    this.hemi.intensity = 0.42 + day * (storm ? 1.13 : 1.84);
    this.hemi.color.setHex(0x8aa9ed).lerp(color(0xd7efff), day);
    this.sunLight.color.setHex(0xfff1d5).lerp(color(0xff9a54), dusk);
    this.sunLight.intensity = (0.18 + day * 2.15) * (storm ? 0.44 : 1);
    this.sunLight.target.position.copy(pos);
    this.sunLight.position
      .copy(u.sun.value)
      .multiplyScalar(h < 0 ? -64 : 64)
      .add(pos);
  }
}
