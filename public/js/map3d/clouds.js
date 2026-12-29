import * as THREE from 'three';
import { G } from './shaderPatches.js';

// Single drifting cloud deck. Uses the same density function as the ground cloud shadows,
// so every shadow on the terrain has a matching cloud overhead.
export function createCloudLayer(size = 2600) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: G.uTime,
      uNoise: G.uNoise,
      uCloudScale: G.uCloudScale,
      uCloudSpeed: G.uCloudSpeed,
      uCloudHeight: G.uCloudHeight,
      uCloudStrength: G.uCloudStrength,
      uSunDir: G.uSunDir,
      uLit: { value: new THREE.Color(1.6, 1.55, 1.5) },
      uShade: { value: new THREE.Color(0.55, 0.6, 0.7) },
      uHorizon: { value: new THREE.Color(0xbccad6) },
      uOpacity: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vW;
      void main() {
        vec4 wp = modelMatrix * vec4( position, 1.0 );
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      #include <common>
      uniform float uTime;
      uniform sampler2D uNoise;
      uniform float uCloudScale;
      uniform vec2 uCloudSpeed;
      uniform float uCloudHeight;
      uniform float uCloudStrength;
      uniform vec3 uLit;
      uniform vec3 uShade;
      uniform vec3 uHorizon;
      uniform float uOpacity;
      varying vec3 vW;
      uniform vec3 uSunDir;
      float density( vec2 p, float detail ) {
        float c = texture2D( uNoise, p + uCloudSpeed * uTime ).r * 0.75;
        c += texture2D( uNoise, mat2( 0.8, -0.6, 0.6, 0.8 ) * p * 2.7 - uCloudSpeed * uTime * 1.6 ).g * 0.25;
        return c + detail;
      }
      void main() {
        vec2 p = vW.xz * uCloudScale;
        float d1 = texture2D( uNoise, p * 7.0 + uCloudSpeed * uTime * 3.0 ).b - 0.5;
        float d2 = texture2D( uNoise, mat2( 0.6, 0.8, -0.8, 0.6 ) * p * 19.0 - uCloudSpeed * uTime * 4.0 ).b - 0.5;
        float detail = d1 * 0.12 + d2 * 0.06;
        float c = density( p, detail );
        float a = smoothstep( 0.5, 0.7, c );
        // thickness toward the sun: lit rims, shaded bellies
        float toSun = density( p + normalize( uSunDir.xz + vec2( 1e-4 ) ) * 0.035, detail * 0.6 );
        float lit = clamp( 0.62 + ( c - toSun ) * 3.2 - smoothstep( 0.6, 0.95, c ) * 0.5, 0.0, 1.0 );
        vec3 col = mix( uShade, uLit, lit );
        vec3 V = normalize( vW - cameraPosition );
        float rim = pow( max( dot( V, uSunDir ), 0.0 ), 6.0 ) * ( 1.0 - smoothstep( 0.55, 0.75, c ) );
        col += uLit * rim * 0.9;
        float d = length( vW.xz - cameraPosition.xz );
        float far = smoothstep( 300.0, 1150.0, d );
        col = mix( col, uHorizon, far * 0.7 );
        a *= ( 1.0 - smoothstep( 750.0, 1290.0, d ) );
        a *= 1.0 - smoothstep( uCloudHeight - 45.0, uCloudHeight - 12.0, cameraPosition.y );
        a *= uOpacity * 0.95 * clamp( uCloudStrength / 0.38, 0.0, 1.0 );
        if ( a < 0.004 ) discard;
        gl_FragColor = vec4( col, a );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size, 1, 1).rotateX(Math.PI / 2), mat);
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  return mesh;
}
