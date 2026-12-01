import * as THREE from 'three';

const FLAME_WIDTH = 1.3;
const FLAME_HEIGHT = 1.35;
const SPARKS = 36;
const SPARK_RISE = 1.7;

const FLAME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Scrolling fbm noise carves a teardrop into licking tongues; the colour ramp
// runs from a white-hot core through orange to a deep red fringe.
const FLAME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uHeat;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      sum += amp * noise(p);
      p *= 2.03;
      amp *= 0.5;
    }
    return sum;
  }

  void main() {
    float y = vUv.y;
    float x = (vUv.x - 0.5) * 2.0;
    float t = uTime * 1.5 + uSeed;
    x += (fbm(vec2(y * 2.2 + uSeed, t * 0.7)) - 0.47) * 0.55 * y;
    float tongues = fbm(vec2(x * 2.6 + uSeed * 3.0, y * 2.4 - t * 1.5));
    float width = mix(0.82, 0.05, pow(y, 0.75)) * (0.7 + 0.6 * tongues);
    float body = smoothstep(width, width * 0.25, abs(x));
    float top = 1.0 - smoothstep(0.3, 0.6 + 0.4 * tongues * uHeat, y);
    float flame = body * top * smoothstep(0.0, 0.07, y);
    vec3 color = mix(vec3(1.0, 0.1, 0.01), vec3(1.0, 0.45, 0.06), smoothstep(0.1, 0.55, flame));
    color = mix(color, vec3(1.0, 0.72, 0.28), smoothstep(0.7, 1.0, flame));
    gl_FragColor = vec4(color * flame * 0.85, 1.0);
  }
`;

/**
 * The fire in the grate: crossed flame cards plus rising sparks, all additive
 * so the bloom pass turns them into a glow. Sits at the model's `AnchorHearth`.
 */
export class HearthFire {
  readonly object = new THREE.Group();

  private readonly flames: THREE.ShaderMaterial[] = [];
  private readonly sparks: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly sparkSeeds = new Float32Array(SPARKS * 3);

  constructor(sparkTexture: THREE.Texture) {
    const card = new THREE.PlaneGeometry(FLAME_WIDTH, FLAME_HEIGHT);
    card.translate(0, FLAME_HEIGHT / 2, 0);
    // Three cards fanned across the grate read as volume from the audience side.
    [-0.5, 0, 0.5].forEach((turn, i) => {
      const material = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uSeed: { value: i * 7.3 }, uHeat: { value: 1 } },
        vertexShader: FLAME_VERTEX,
        fragmentShader: FLAME_FRAGMENT,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const flame = new THREE.Mesh(card, material);
      flame.rotation.y = turn;
      flame.position.set((i - 1) * 0.22, 0, (i - 1) * 0.06);
      flame.scale.setScalar(1 - Math.abs(i - 1) * 0.18);
      this.flames.push(material);
      this.object.add(flame);
    });

    for (let i = 0; i < SPARKS; i++) {
      this.sparkSeeds.set([Math.random() - 0.5, Math.random(), Math.random() - 0.5], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    this.sparks = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        map: sparkTexture,
        color: new THREE.Color(2.4, 1.1, 0.3),
        size: 0.07,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sparks.frustumCulled = false;
    this.object.add(this.sparks);
  }

  /** `seconds` drives the motion; `heat` (0..1) is how hard the draw is fanning the fire. */
  update(seconds: number, heat: number): void {
    for (const material of this.flames) {
      material.uniforms.uTime.value = seconds;
      material.uniforms.uHeat.value = 1 + heat;
    }
    this.object.scale.y = 1 + heat * 0.35;

    const position = this.sparks.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < SPARKS; i++) {
      const sx = this.sparkSeeds[i * 3];
      const life = (this.sparkSeeds[i * 3 + 1] + seconds * (0.22 + 0.12 * Math.abs(sx))) % 1;
      position.setXYZ(
        i,
        sx * 1.1 + Math.sin(seconds * 2 + i) * 0.08 * life,
        // Sparks die out as they climb: past the top they are parked out of sight.
        life < 0.85 ? 0.2 + life * SPARK_RISE : -5,
        this.sparkSeeds[i * 3 + 2] * 0.4,
      );
    }
    position.needsUpdate = true;
  }
}
