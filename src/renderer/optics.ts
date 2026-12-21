import * as T from "three";
import type { Camera } from "./camera";
import { dt, type State, type V } from "../core";
import { LENS, WHITE, mouths, rCapture, sink, source } from "../wonders";
import fragmentShader from "./optics.glsl?raw";

export function lensGeometry(cam: Camera, strength: number) {
  const m = cam.matrix.elements;
  const [x, y] = cam.project(0, 0, 0);
  const radius =
    m[15] > 0.001
      ? (14 * Math.sqrt(strength * Math.max(0, -m[11])) * cam.h) /
        (0.788 * m[15])
      : 0;
  return { x, y, radius };
}

// Invert the same mapping for pointer selection and outlines on both images.
export function imagesAt(
  lens: ReturnType<typeof lensGeometry> | undefined,
  x: number,
  y: number,
) {
  if (!lens?.radius) return [[x, y]];
  const dx = x - lens.x,
    dy = y - lens.y,
    d = Math.hypot(dx, dy) || 0.001;
  const shift = Math.sqrt(0.25 + (lens.radius / d) ** 2);
  return [0.5 + shift, 0.5 - shift]
    .filter((k) => Math.abs(k * d) > 0.21 * lens.radius)
    .map((k) => [lens.x + k * dx, lens.y + k * dy]);
}

// Sample the live particle buffer, including any edits and the current camera.
// Each split view owns its target in the corresponding WebGL context.
export class Optics {
  private target = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private uniforms = {
    sky: { value: this.target.texture },
    viewport: { value: new T.Vector2() },
    a: { value: new T.Vector3() },
    b: { value: new T.Vector3() },
    time: { value: 0 },
    mode: { value: 0 },
  };
  private quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader,
    }),
  );
  draw(renderer: T.WebGLRenderer, scene: T.Scene, cam: Camera, w: State) {
    const u = this.uniforms;
    const project = (out: T.Vector3, p: V, r: number) => {
      const pos = new T.Vector4(...p, 1).applyMatrix4(cam.matrix);
      out.set(
        (pos.x / pos.w + 1) * cam.w * 0.5,
        (pos.y / pos.w + 1) * cam.h * 0.5,
        pos.w > 0.001 ? (r * cam.h) / (0.788 * pos.w) : 0,
      );
      return pos.w;
    };
    u.mode.value = w.preset === LENS ? 2 : w.preset === WHITE ? 1 : 0;
    u.time.value = w.tick * dt;
    u.viewport.value.set(cam.w, cam.h);
    if (w.preset === LENS) {
      const { x, y, radius } = lensGeometry(cam, w.r.lens);
      u.a.value.set(x, cam.h - y, radius);
    } else if (w.preset === WHITE) {
      project(u.a.value, source, 3.1);
      project(u.b.value, sink, rCapture);
    } else {
      project(u.a.value, mouths[0], w.r.throat);
      project(u.b.value, mouths[1], w.r.throat);
    }
    this.target.setSize(cam.w, cam.h);
    renderer.setRenderTarget(this.target);
    renderer.render(scene, cam.c);
    renderer.setRenderTarget(null);
    renderer.render(this.quad, cam.c);
  }
}
