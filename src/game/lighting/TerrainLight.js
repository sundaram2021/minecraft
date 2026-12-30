import * as THREE from 'three';

// Low-cost vertex lighting for machines without a hardware WebGL driver.
// Texture cutouts, ambient occlusion, face shading, fog and torch falloff stay active.
export function terrainLight(map) {
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    tile: { value: map },
    sky: { value: new THREE.Color() },
    sun: { value: new THREE.Color() },
    dir: { value: new THREE.Vector3() },
    light: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    vertexColors: true,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec3 lit;
      varying vec2 tileUV;
      uniform vec3 dir,sky,sun;
      uniform vec4 light[4];
      void main(){
        tileUV=uv;
        lit=sky+sun*max(dot(normal,dir),0.);
        for(int i=0;i<4;i++){
          if(light[i].w>0.){
            vec3 diff=light[i].xyz-position;
            float d2=dot(diff,diff);
            lit+=vec3(1.,.55,.18)*light[i].w*max(0.,1.-d2*.012)/(1.5+d2);
          }
        }
        lit*=color;
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec3 lit;
      varying vec2 tileUV;
      uniform sampler2D tile;
      void main(){
        vec4 texel=texture2D(tile,tileUV);
        #ifdef CUTOUT
        if(texel.a<.45)discard;
        #endif
        gl_FragColor=vec4(texel.rgb*lit,1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  material.updateLights = (sky, lights) => {
    uniforms.sky.value.copy(sky.hemi.color).multiplyScalar(sky.hemi.intensity * 0.33);
    uniforms.sun.value.copy(sky.sunLight.color).multiplyScalar(sky.sunLight.intensity * 0.38);
    uniforms.dir.value.subVectors(sky.sunLight.position, sky.sunLight.target.position).normalize();
    lights.pool.forEach(({ position: p, intensity }, i) =>
      uniforms.light.value[i].set(p.x, p.y, p.z, intensity),
    );
  };
  return material;
}
