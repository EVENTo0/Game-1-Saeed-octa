import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Original serving pot used by the quest pickup, story and Mansour. */
export function buildDallahGeometry() {
  const points = [
    [0, -0.08], [0.066, -0.08], [0.064, -0.06], [0.083, -0.025], [0.078, 0.023],
    [0.045, 0.068], [0.042, 0.098], [0.067, 0.107], [0.031, 0.14], [0, 0.163],
  ];
  const body = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 16);
  const handle = new THREE.TorusGeometry(0.063, 0.009, 6, 12, Math.PI);
  handle.rotateZ(-Math.PI / 2).translate(0.053, 0.024, 0);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.063, -0.012, 0), new THREE.Vector3(-0.114, 0.012, 0),
    new THREE.Vector3(-0.144, 0.074, 0), new THREE.Vector3(-0.16, 0.107, 0),
  ]);
  const spout = new THREE.TubeGeometry(curve, 9, 0.014, 6, false);
  const geometry = mergeGeometries([body, handle, spout]);
  for (const part of [body, handle, spout]) part.dispose();
  return geometry;
}
