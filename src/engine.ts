import { rendererName } from "./compute/device";
import { SYSTEM } from "./system";
import { setup, CPU, forceCPU } from "./compute/backend";
import type { GPU } from "./compute/gpu";
import { GL } from "./renderer/gl";
import { Camera } from "./renderer/camera";
import { dt, S, type Backend, type State } from "./core";
import { create, distances } from "./presets";
import { WORM, isWonder, usesOptics, wonders } from "./wonders";
const query = new URLSearchParams(location.search);
function initialWorld() {
  const index = wonders.findIndex(w => query.has(w.key));
  if (index >= 0) return create(WORM + index);
  if (query.has("blackhole")) return create(3);
  if (query.has("system")) return create(SYSTEM, query.has("dense") ? 100000 : 20000);
  if (query.has("compact")) return create(11);
  if (query.has("merger")) return create(12);
  if (query.has("tide")) return create(13);
  return create();
}
export class Engine {
  w = initialWorld();
  rendererName = rendererName();
  get profile() {
    return this.w.r.samples ?? 64;
  }
  get reason() {
    const r = this.w.r;
    if (forceCPU) return "网址指定 CPU 调试模式";
    if (usesOptics(this.w.preset)) return "奇观光学渲染与粒子计算";
    if (!this.gpu || this.gpu.lost) return "未获得硬件 WebGPU";
    if (this.compare) return "同步对照";
    const stars = this.w.data.length / S;
    const paramBytes =
      (32 +
        r.fields.length * 12 +
        stars +
        36 +
        (r.formula ? 512 : 0)) *
      4;
    if (
      !this.w.data.length ||
      this.w.data.byteLength > this.gpu.d.limits.maxStorageBufferBindingSize
    )
      return "缓冲区规格";
    if (paramBytes > this.gpu.d.limits.maxStorageBufferBindingSize)
      return "局部场或规则缓冲超出设备上限";
    return "";
  }
  cam = new Camera();
  private running = true;
  get play() {
    return this.running;
  }
  set play(v: boolean) {
    if (!v && this.running) this.act(() => {});
    this.running = v;
  }
  speed = 1;
  heat = 0;
  gpu?: GPU;
  cpu = new CPU();
  backend!: Backend;
  private selectBackend(): Backend {
    return this.gpu && !this.reason ? this.gpu : this.cpu;
  }
  gl?: GL;
  gc = document.createElement("canvas");
  cc = document.createElement("canvas");
  elapsed = 0;
  last = 0;
  sample = 0;
  frames = 0;
  steps = 0;
  debt = 0;
  fps = 0;
  hz = 0;
  ms = 0;
  renderMs = 0;
  busy = false;
  actions: { fn: () => void | Promise<void>; edit: boolean }[] = [];
  compare = false;
  holes = 0;
  get blackHole() {
    return this.holes > 0;
  }
  countHoles() {
    let n = 0;
    for (let i = 19; i < this.w.data.length; i += S)
      if (this.w.data[i] === 2) n++;
    this.holes = n;
  }
  offset = 0;
  sampled = () => {};
  failure = (msg: string) => console.warn(msg);
  after = () => {};
  frameHook = () => {};
  update = () => {};
  constructor(public root: HTMLElement) {
    root.append(this.cc, this.gc);
  }
  async init() {
    this.gpu = await setup(this.gc);
    this.countHoles();
    this.backend = this.selectBackend();
    if (
      this.gpu &&
      this.w.r.samples === undefined &&
      /nvidia|amd/i.test(this.gpu.adapter)
    )
      this.w.r.samples = 256;
    this.resetCamera();
    requestAnimationFrame(this.loop);
  }
  resetCamera() {
    const fit = isWonder(this.w.preset) ? Math.max(1, innerHeight / innerWidth) : 1;
    this.cam.reset(distances[this.w.preset] * fit);
  }
  get algorithm() {
    if (usesOptics(this.w.preset) && !this.w.r.G && !this.w.r.formula) return "固定场与粒子轨迹";
    return this.w.data.length / S <= 8 * this.profile
      ? "精确 N-body"
      : this.backend === this.cpu
        ? this.w.r.life
          ? "空间哈希"
          : "Barnes–Hut"
        : "Barnes–Hut 引力";
  }
  act(fn: () => void | Promise<void>, edit = false) {
    this.actions.push({ fn, edit });
  }
  change(w: State) {
    this.w = w;
    this.countHoles();
    this.debt = 0;
    this.gpu?.reset();
    this.resetCamera();
    this.update();
  }
  single() {
    this.play = false;
    this.debt = 0;
    this.act(() => {
      this.requestSteps++;
    });
  }
  requestSteps = 0;
  cpuStepMs = 0;
  before = (n: number) => Promise.resolve();
  edited = () => {};
  async execute(n: number) {
    let start = performance.now();
    await Promise.all([this.before(n), this.backend.run(this.w, n)]);
    if (this.backend === this.cpu && this.blackHole) this.countHoles();
    this.steps += n;
    this.ms = performance.now() - start;
    if (this.backend === this.cpu) this.cpuStepMs = this.ms / n;
  }
  async pump(now: number) {
    this.busy = true;
    try {
      const pending = this.actions.splice(0);
      if (this.gpu?.lost) {
        this.gpu = await setup(this.gc);
        this.gpu?.reset();
      }
      const sample = now - this.sample > 400 && this.play;
      if ((sample || pending.length) && !this.gpu?.lost)
        await this.backend.sync(this.w);
      if (this.backend === this.gpu && this.gpu?.pollForge(this.w)) {
        this.countHoles();
        this.gpu.reset();
      }
      for (let { fn, edit } of pending) {
        await fn();
        if (edit) {
          this.countHoles();
          this.gpu?.reset();
          this.edited();
        }
      }
      const engine = this.selectBackend();
      if (engine !== this.backend) {
        if (!this.gpu?.lost) await this.backend.sync(this.w);
        this.backend = engine;
        this.gpu?.reset();
      }
      if (this.requestSteps) {
        let steps = this.requestSteps;
        this.requestSteps = 0;
        await this.execute(steps);
      }

      if (sample || pending.length) {
        if (!this.play && pending.length) await this.backend.sync(this.w);
        this.sample = now;
        this.sampled();
      }
      // Bound command latency when a custom expression makes a CPU step expensive.
      const budget =
        this.backend === this.cpu
          ? this.w.r.formula
            ? 1
            : Math.max(1, Math.floor(75 / Math.max(1, this.cpuStepMs)))
          : 4;
      let n = Math.min(Math.floor(this.debt / dt), 16, budget);
      if (n > 0 && this.play) {
        this.debt -= n * dt;
        await this.execute(n);
      }
    } catch (e) {
      this.play = false;
      this.failure(String(e));
    } finally {
      this.busy = false;
    }
  }
  loop = (now: number) => {
    const elapsed = Math.min(0.1, (now - this.last) * 0.001);
    this.last = now;
    this.elapsed += elapsed;
    this.frames++;
    if (this.elapsed >= 0.6) {
      this.fps = Math.round(this.frames / this.elapsed);
      this.hz = Math.round(this.steps / this.elapsed);
      this.elapsed = this.frames = this.steps = 0;
    }
    this.debt = this.play
      ? Math.min(dt * 20, this.debt + elapsed * this.speed)
      : 0;
    if (!this.busy) void this.pump(now);
    this.frameHook();
    let box = this.root.getBoundingClientRect();
    this.cam.update(
      Math.max(1, Math.round(box.width)),
      Math.max(1, Math.round(box.height)),
      this.offset,
      elapsed,
    );
    let start = performance.now(),
      gpu = this.backend === this.gpu;
    this.cc.hidden = gpu;
    this.gc.hidden = !gpu;
    if (gpu) this.gpu!.draw(this.w, this.cam, this.heat);
    else (this.gl ??= new GL(this.cc)).draw(this.w, this.cam, this.heat);
    this.after();
    this.renderMs = performance.now() - start;
    requestAnimationFrame(this.loop);
  };
}
