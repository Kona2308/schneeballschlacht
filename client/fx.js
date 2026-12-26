import * as THREE from 'three';
import { part, merge } from './geo.js';
import { WORLD, heightAt, groundAt, iceAt, stepBall, hitObstacle, BALL_G } from '../shared/game.js';
const { PI } = Math;

export function createFx(scene, smokes) {
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  // Schneebrocken, Funken, Rauch
  const N = 700, bits = Array.from({ length: N }, () => ({ life: 0 })); let next = 0;
  const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 1, emissive: '#8fa6cf', emissiveIntensity: 0.25 }), N);
  im.frustumCulled = false; im.castShadow = false; scene.add(im);
  for (let i = 0; i < N; i++) { dummy.scale.setScalar(0); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); im.setColorAt(i, col.set('#fff')); }
  function spawn(o) { const i = next; next = (next + 1) % N; bits[i] = { g: 9, grow: 0, ...o, max: o.life }; im.setColorAt(i, col.set(o.color || '#ffffff')); im.instanceColor.needsUpdate = true; }
  const rnd = (a) => (Math.random() - 0.5) * 2 * a;
  function burst(x, y, z, n, sp, size) { for (let i = 0; i < n; i++) spawn({ x: x + rnd(0.1), y: y + rnd(0.1), z: z + rnd(0.1), vx: rnd(sp), vy: Math.random() * sp * 1.1, vz: rnd(sp), s: size * (0.35 + Math.random()), life: 0.45 + Math.random() * 0.5 }); }

  // Fußspuren
  const F = 360, foot = new THREE.InstancedMesh(new THREE.CircleGeometry(0.15, 10).rotateX(-PI / 2).scale(0.75, 1, 1.35), new THREE.MeshBasicMaterial({ color: '#7f97c8', transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), F);
  foot.frustumCulled = false; let fi = 0; for (let i = 0; i < F; i++) foot.setMatrixAt(i, im.matrix.clone().makeScale(0, 0, 0)); scene.add(foot);
  const steps = new Map(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  function footprint(id, x, y, z, yaw) {
    const s = steps.get(id) || { x, z, side: 1 }; steps.set(id, s);
    if (Math.hypot(x - s.x, z - s.z) < 0.75) return false;
    s.x = x; s.z = z; s.side *= -1;
    const h = heightAt(x, z); if (Math.abs(h - y) > 0.12 || iceAt(x, z)) return true;
    const fx = x + Math.cos(yaw) * 0.16 * s.side, fz = z - Math.sin(yaw) * 0.16 * s.side;
    n.set(heightAt(fx - 0.2, fz) - heightAt(fx + 0.2, fz), 0.4, heightAt(fx, fz - 0.2) - heightAt(fx, fz + 0.2)).normalize();
    dummy.position.set(fx, heightAt(fx, fz) + 0.025, fz); dummy.quaternion.setFromAxisAngle(up, yaw).premultiply(q.setFromUnitVectors(up, n)); dummy.scale.setScalar(1); dummy.updateMatrix(); foot.setMatrixAt(fi, dummy.matrix); foot.instanceMatrix.needsUpdate = true; fi = (fi + 1) % F;
    return true;
  }

  // Schneebälle
  const ballGeo = new THREE.IcosahedronGeometry(1, 2), ballMat = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.95, emissive: '#b9cdf5', emissiveIntensity: 0.3 });
  { const p = ballGeo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + Math.sin(p.getX(i) * 9) * Math.cos(p.getY(i) * 8 + p.getZ(i) * 7) * 0.06; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } }
  const balls = new Map();
  function addBall(key, v, giant, late = 0) {
    const m = new THREE.Mesh(ballGeo, ballMat); m.castShadow = true; m.scale.setScalar(giant ? 0.5 : 0.16); m.position.set(v.x, v.y, v.z); scene.add(m);
    const b = { ...v, r: giant ? 0.5 : 0.16, giant, m, late, age: 0 }; balls.set(key, b); return b;
  }
  function endBall(key, x, y, z, quiet) {
    const b = balls.get(key); if (!b) return null;
    balls.delete(key); scene.remove(b.m);
    if (!b.gone && !quiet) burst(x ?? b.x, y ?? b.y, z ?? b.z, b.giant ? 60 : 16, b.giant ? 7 : 3.2, b.giant ? 0.16 : 0.07);
    return b;
  }

  // Zielbogen
  const DOTS = 34, dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff6a3d', transparent: true, opacity: 0.9, toneMapped: false, fog: false }), DOTS); dots.frustumCulled = false; dots.visible = false; scene.add(dots);
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.32, 28), new THREE.MeshBasicMaterial({ color: '#ff6a3d', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false, toneMapped: false, fog: false })); mark.visible = false; scene.add(mark);
  function arc(v, cam, r = 0.16) {
    dots.visible = mark.visible = !!v; if (!v) return;
    const b = { ...v }; let i = 0, hit = false;
    for (let k = 0; k < 90 && !hit; k++) {
      const h = 1 / 60; b.vy -= BALL_G * h; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; hit = hitObstacle(b.x, b.y, b.z, r);
      if (k > 3 && k % 2 === 0 && i < DOTS) { dummy.position.set(b.x, b.y, b.z); dummy.quaternion.identity(); dummy.scale.setScalar(0.6 + k * 0.025); dummy.updateMatrix(); dots.setMatrixAt(i++, dummy.matrix); }
    }
    dots.count = i; dots.instanceMatrix.needsUpdate = true; mark.visible = hit; mark.position.set(b.x, b.y, b.z); mark.quaternion.copy(cam.quaternion);
  }

  // Gegenstände
  const model = {
    cocoa: () => [part(new THREE.CylinderGeometry(0.27, 0.23, 0.46, 18), '#cf3a25'), part(new THREE.TorusGeometry(0.14, 0.04, 8, 16), '#cf3a25', { p: [0.29, 0, 0] }), part(new THREE.CylinderGeometry(0.235, 0.235, 0.02, 18), '#5a3322', { p: [0, 0.23, 0] }), ...[[-0.08, 0.05], [0.09, -0.04], [0, -0.11]].map(([x, z]) => part(new THREE.SphereGeometry(0.075, 10, 8), '#fff6ea', { p: [x, 0.26, z] }))],
    sack: () => [part(new THREE.SphereGeometry(0.33, 16, 12), '#b98a56', { s: [1, 0.95, 1] }), part(new THREE.TorusGeometry(0.2, 0.05, 8, 16), '#7b5232', { p: [0, 0.27, 0], r: [PI / 2, 0, 0] }), ...[0, 2.1, 4.2].map((a) => part(new THREE.SphereGeometry(0.14, 12, 9), '#ffffff', { p: [Math.cos(a) * 0.12, 0.37, Math.sin(a) * 0.12] }))],
    giant: () => [part(new THREE.IcosahedronGeometry(0.5, 3), '#ffffff')],
    boots: () => [-0.15, 0.15].flatMap((x) => [part(new THREE.CapsuleGeometry(0.12, 0.26, 4, 10), '#8a56d6', { p: [x, 0.05, 0.06] }), part(new THREE.CapsuleGeometry(0.115, 0.17, 4, 10), '#8a56d6', { p: [x, -0.12, -0.08], r: [PI / 2, 0, 0] }), part(new THREE.TorusGeometry(0.12, 0.045, 8, 14), '#fff3dc', { p: [x, 0.24, 0.06], r: [PI / 2, 0, 0] })]),
  };
  const HUE = { cocoa: '#ff8a5c', sack: '#ffc65c', giant: '#7cc4ff', boots: '#b98cff' }, imat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.06 });
  const items = WORLD.items.map((i) => {
    const g = new THREE.Group(), m = new THREE.Mesh(merge(model[i.kind]()), imat); m.castShadow = true;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 32).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: HUE[i.kind], transparent: true, opacity: 0.85, depthWrite: false })); ring.position.y = 0.09;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 2.6, 20, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(HUE[i.kind]) } }, vertexShader: 'varying float h,e;void main(){h=uv.y;vec4 v=modelViewMatrix*vec4(position,1.);e=abs(dot(normalize(normalMatrix*normal),normalize(v.xyz)));gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float h,e;uniform vec3 c;void main(){gl_FragColor=vec4(c,.5*pow(1.-h,2.)*e*e);}' })); beam.position.y = 1.35;
    g.add(m, ring, beam); g.position.set(i.x, heightAt(i.x, i.z), i.z); scene.add(g); return { g, m };
  });

  let puff = 0;
  return {
    burst, footprint, addBall, endBall, balls, arc, items,
    forget: (id) => steps.delete(id),
    clear() { for (const k of [...balls.keys()]) endBall(k, 0, 0, 0, true); steps.clear(); },
    update(dt, time, cam) {
      for (const [k, b] of balls) {
        b.age += dt; if (b.age > 7 || (b.gone && b.age - b.gone > 1.5)) { endBall(k, 0, 0, 0, true); continue; }
        if (b.gone) continue;
        let h = dt; if (b.late > 0) { const c = Math.min(b.late, dt * 0.8); b.late -= c; h += c; }
        if (stepBall(b, h)) { burst(b.x, b.y, b.z, b.giant ? 60 : 14, b.giant ? 7 : 3, b.giant ? 0.16 : 0.07); b.gone = b.age; b.m.visible = false; b.onEnd?.(b); }
        b.m.position.set(b.x, b.y, b.z); b.m.rotation.x += dt * 9; b.m.rotation.z += dt * 5;
        if (!b.gone && Math.random() < dt * 30) spawn({ x: b.x, y: b.y, z: b.z, vx: rnd(0.4), vy: 0, vz: rnd(0.4), s: b.r * 0.22, life: 0.4, g: 3 });
      }
      if ((puff -= dt) < 0) {
        puff = 0.14;
        for (const s of smokes) if (s.distanceTo(cam.position) < 60) spawn({ x: s.x + rnd(0.1), y: s.y, z: s.z + rnd(0.1), vx: 0.35 + rnd(0.15), vy: 1.1, vz: rnd(0.15), s: 0.16, life: 2.6, g: -0.1, grow: 0.22, color: '#dfe3ee' });
        for (const f of WORLD.fires) if (Math.random() < 0.6) spawn({ x: f.x + rnd(0.25), y: f.y + 0.8, z: f.z + rnd(0.25), vx: rnd(0.5), vy: 1.6 + Math.random(), vz: rnd(0.5), s: 0.024, life: 1.1, g: -0.4, color: '#ff8a2a' });
      }
      let any = false;
      for (let i = 0; i < N; i++) {
        const b = bits[i]; if (b.life <= 0) continue; any = true;
        b.life -= dt; b.vy -= b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.s += b.grow * dt;
        if (b.g > 0) { const g = groundAt(b.x, b.z, b.y); if (b.y < g) { b.y = g; b.vx *= 0.5; b.vz *= 0.5; b.vy = 0; } }
        dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(b.life * 5, b.life * 4, 0); dummy.scale.setScalar(b.life <= 0 ? 0 : b.s * Math.min(1, (b.life / b.max) * 2.2)); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
      }
      if (any) im.instanceMatrix.needsUpdate = true;
      items.forEach(({ m }, i) => { m.position.y = 0.85 + Math.sin(time * 2 + i) * 0.1; m.rotation.y = time * 1.2 + i; });
    },
  };
}
