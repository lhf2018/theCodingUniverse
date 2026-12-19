import { PerspectiveCamera, Vector3, Matrix4 } from "three";
import { clamp, type V } from "../core";
export class Camera {
  c = new PerspectiveCamera(43, 1, 0.01, 50000);
  matrix = new Matrix4();
  center = new Vector3();
  target = new Vector3();
  yaw = 0;
  pitch = 0;
  radius = 108;
  zoom = 108;
  spin = false;
  free = false;
  held = new Set<string>();
  private offsetVector = new Vector3();
  get moving() {
    return ["KeyW", "KeyS", "KeyA", "KeyD", "KeyQ", "KeyE"].some(
      (k) => this.keys.has(k) || this.held.has(k),
    );
  }
  setFree(value: boolean) {
    this.free = value;
    this.spin = false;
    this.dx = this.dy = 0;
    this.held.clear();
    this.zoom = this.radius;
    this.target.copy(this.center);
  }
  wheel(delta: number) {
    if (this.free)
      this.move(0, 0, clamp(delta, -300, 300) * this.radius * 0.00075);
    else this.zoom *= Math.exp(delta * 0.001);
  }
  keys = new Set<string>();
  dx = 0;
  dy = 0;
  w = 1;
  h = 1;
  offset = 0;
  reset(d: number) {
    this.setFree(false);
    this.target.set(0, 0, 0);
    this.center.copy(this.target);
    this.radius = this.zoom = d;
    this.yaw = this.pitch = this.dx = this.dy = 0;
    this.spin = false;
  }
  move(x: number, y: number, z = 0) {
    this.target.add(new Vector3(x, y, z).applyQuaternion(this.c.quaternion));
  }
  drag(x: number, y: number, pan: boolean) {
    if (pan) this.move(-x * this.unit, y * this.unit);
    else {
      this.dx -= x * 0.006;
      this.dy += y * 0.006;
    }
  }
  get unit() {
    return (this.radius * 0.788) / this.h;
  }
  update(w: number, h: number, offset: number, dt: number) {
    this.w = w;
    this.h = h;
    this.offset = offset;
    let c = this.c,
      t = 1 - Math.exp(-dt * 16),
      key = (a: string) => Number(this.keys.has(a) || this.held.has(a)),
      v =
        dt * this.radius * (key("ShiftLeft") || key("ShiftRight") ? 1.1 : 0.27);
    this.move(
      (key("KeyD") - key("KeyA")) * v,
      0,
      (key("KeyS") - key("KeyW")) * v,
    );
    this.target.y += (key("KeyE") - key("KeyQ")) * v;
    // In free flight the view pivots about the eye, never about the focus plane.
    if (this.free)
      this.offsetVector.setFromSphericalCoords(
        this.radius,
        Math.PI / 2 - this.pitch,
        this.yaw,
      );
    this.yaw += this.dx * t + (this.spin ? dt * 0.1 : 0);
    this.pitch = clamp(this.pitch + this.dy * t, -1.56, 1.56);
    this.dx *= 1 - t;
    this.dy *= 1 - t;
    this.zoom = clamp(this.zoom, 0.03, 1e5);
    this.radius += (this.zoom - this.radius) * t;
    if (this.free) {
      this.offsetVector.sub(
        c.position.setFromSphericalCoords(
          this.radius,
          Math.PI / 2 - this.pitch,
          this.yaw,
        ),
      );
      this.center.add(this.offsetVector);
      this.target.add(this.offsetVector);
    }
    this.center.lerp(this.target, t);
    c.near = this.radius * 0.0002;
    c.far = Math.max(5000, this.radius * 40);
    c.setViewOffset(w, h, offset, 0, w, h);
    c.position
      .setFromSphericalCoords(this.radius, Math.PI / 2 - this.pitch, this.yaw)
      .add(this.center);
    c.lookAt(this.center);
    c.updateMatrixWorld();
    this.matrix.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
  }
  project(x: number, y: number, z: number) {
    let t = new Vector3(x, y, z).applyMatrix4(this.matrix);
    return [((1 + t.x) * this.w) / 2, ((1 - t.y) * this.h) / 2, t.z];
  }
  point(x: number, y: number, depth = 0): V {
    return new Vector3(
      (x - this.w / 2 + this.offset) * this.unit * (1 + depth),
      (this.h / 2 - y) * this.unit * (1 + depth),
      -this.radius * depth,
    )
      .applyQuaternion(this.c.quaternion)
      .add(this.center)
      .toArray();
  }
}
