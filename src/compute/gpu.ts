import accrete from "./accrete.wgsl?raw";
import { holeIndices, majorCount, starIndices, SYSTEM } from "../system";
import type { Backend, State } from "../core";
import { S, compact } from "../core";
import type { Camera } from "../renderer/camera";
import { encode } from "../rules/math";
import step from "./step.wgsl?raw";
import draw from "./draw.wgsl?raw";
import prep from "./prep.wgsl?raw";
import local from "./local.wgsl?raw";

const HEADER = 32;
function tableSize(n: number) {
  let size = 1024;
  while (size < Math.max(1024, n * 2)) size *= 2;
  return size;
}
export class GPU implements Backend {
  label = "WebGPU";
  pair: GPUBuffer[] = [];
  stages: GPUBindGroup[] = [];
  views: GPUBindGroup[] = [];
  compute: GPUComputePipeline;
  preparePass: GPUComputePipeline;
  clock: GPUComputePipeline;
  hash: GPUComputePipeline;
  collide: GPUComputePipeline;
  private tally: GPUBuffer;
  pendingCaptures = 0;
  pendingHits = 0;
  capture: GPUComputePipeline;
  sinks: GPUBindGroup[] = [];
  preps: GPUBindGroup[] = [];
  locals: GPUBindGroup[] = [];
  collides: GPUBindGroup[] = [];
  clocks: GPUBindGroup[] = [];
  stars: GPURenderPipeline;
  tone: GPURenderPipeline;
  ctx: GPUCanvasContext;
  params: GPUBuffer;
  view: GPUBuffer;
  holes: GPUBuffer;
  drawHoles: GPUBuffer;
  links: GPUBuffer;
  grid: GPUBuffer;
  meta: GPUBuffer;
  read?: GPUBuffer;
  hdr?: GPUTexture;
  resolve?: GPUBindGroup;
  primaries?: GPUBuffer;
  private boundSize = 0;
  private table = 0;
  private paramBytes = 0;
  private formula = "";
  private encoded = new Float32Array(0);
  active = 0;
  dirty = true;
  lost = false;
  constructor(
    public d: GPUDevice,
    public canvas: HTMLCanvasElement,
    public adapter: string,
  ) {
    d.lost.then(() => (this.lost = true));
    let format = navigator.gpu.getPreferredCanvasFormat();
    this.ctx = canvas.getContext("webgpu")!;
    this.ctx.configure({ device: d, format, alphaMode: "premultiplied" });
    const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    this.tally = d.createBuffer({
      size: 16,
      usage: storage,
    });
    this.params = d.createBuffer({
      size: 4096,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.paramBytes = 4096;
    this.view = d.createBuffer({
      size: 80,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.holes = d.createBuffer({ size: 4, usage: storage });
    this.drawHoles = d.createBuffer({ size: 68, usage: storage });
    this.links = d.createBuffer({ size: 4, usage: storage });
    this.grid = d.createBuffer({ size: 16, usage: storage });
    this.meta = d.createBuffer({ size: 16, usage: storage });
    const pipe = (code: string, entryPoint: string) =>
      d.createComputePipeline({
        layout: "auto",
        compute: { module: d.createShaderModule({ code }), entryPoint },
      });
    this.compute = pipe(step, "main");
    this.preparePass = pipe(prep, "prepare");
    this.clock = pipe(prep, "clock");
    this.capture = pipe(accrete, "capture");
    this.hash = pipe(local, "hash");
    this.collide = pipe(local, "collide");
    let module = d.createShaderModule({ code: draw });
    let add: GPUBlendComponent = { srcFactor: "one", dstFactor: "one" };
    this.stars = d.createRenderPipeline({
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      primitive: { topology: "triangle-strip" },
      fragment: {
        module,
        entryPoint: "fs",
        targets: [{ format: "rgba16float", blend: { color: add, alpha: add } }],
      },
    });
    this.tone = d.createRenderPipeline({
      layout: "auto",
      vertex: { module, entryPoint: "quad" },
      fragment: { module, entryPoint: "tone", targets: [{ format }] },
    });
  }
  reset() {
    this.pendingCaptures = 0;
    this.pendingHits = 0;
    this.dirty = true;
  }
  private ensureParams(bytes: number) {
    if (bytes <= this.paramBytes) return;
    this.params.destroy();
    this.paramBytes = Math.max(bytes, this.paramBytes * 2);
    this.params = this.d.createBuffer({
      size: this.paramBytes,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.boundSize = 0;
  }
  private bind(
    pipeline: GPUComputePipeline | GPURenderPipeline,
    buffers: GPUBuffer[],
    size: number,
  ) {
    return this.d.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: buffers.map((buffer, binding) => ({
        binding,
        resource: {
          buffer,
          size: this.pair.includes(buffer) ? size : buffer.size,
        },
      })),
    });
  }
  prepare(w: State) {
    let { d } = this,
      size = w.data.byteLength,
      n = w.data.length / S,
      table = tableSize(n);
    if (this.boundSize !== size || this.table !== table) {
      this.boundSize = size;
      this.table = table;
      if (
        !this.pair[0] ||
        this.pair[0].size < size ||
        this.pair[0].size > Math.max(8e6, size * 4)
      ) {
        this.pair.forEach((b) => b.destroy());
        this.read?.destroy();
        this.pair = [0, 1].map(() =>
          d.createBuffer({
            size,
            usage:
              GPUBufferUsage.STORAGE |
              GPUBufferUsage.COPY_DST |
              GPUBufferUsage.COPY_SRC,
          }),
        );
        this.read = d.createBuffer({
          size,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        });
      }
      const storage =
        GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
      this.holes.destroy();
      this.links.destroy();
      this.grid.destroy();
      this.drawHoles.destroy();
      this.holes = d.createBuffer({ size: Math.max(4, n * 4), usage: storage });
      this.links = d.createBuffer({ size: Math.max(4, n * 4), usage: storage });
      this.grid = d.createBuffer({ size: table * 16, usage: storage });
      this.drawHoles = d.createBuffer({
        size: Math.max(68, (1 + Math.min(n, 256)) * 4),
        usage: storage,
      });
      this.stages = this.pair.map((b, i) =>
        this.bind(
          this.compute,
          [
            b,
            this.pair[1 - i],
            this.params,
            this.links,
            this.grid,
            this.holes,
            this.tally,
            this.meta,
          ],
          size,
        ),
      );
      this.sinks = this.pair.map((b) =>
        this.bind(this.capture, [b, this.params, this.tally, this.holes], size),
      );
      this.preps = this.pair.map((b) =>
        this.bind(this.preparePass, [b, this.params, this.meta], size),
      );
      this.locals = this.pair.map((b) =>
        this.bind(
          this.hash,
          [b, this.params, this.tally, this.links, this.grid, this.meta],
          size,
        ),
      );
      this.collides = this.pair.map((b) =>
        this.bind(
          this.collide,
          [b, this.params, this.tally, this.links, this.grid, this.meta],
          size,
        ),
      );
      this.clocks = this.pair.map((b) =>
        this.bind(this.clock, [b, this.params, this.meta], size),
      );
      this.views = this.pair.map((b) =>
        this.bind(this.stars, [b, this.view, this.drawHoles], size),
      );
      this.dirty = true;
    }
    if (this.dirty) {
      d.queue.writeBuffer(
        this.pair[this.active],
        0,
        w.data as Float32Array<ArrayBuffer>,
      );
      this.dirty = false;
    }
  }
  private pack(w: State) {
    const r = w.r,
      stars = starIndices(w.data),
      fields = r.fields.flatMap((f) => [
        ...f.p,
        f.r,
        ...f.axis,
        f.k,
        f.kind === "gravity" ? 1 : f.kind === "vortex" ? 2 : 3,
        0,
        0,
        0,
      ]);
    if (r.formula !== this.formula) {
      this.formula = r.formula;
      this.encoded = r.formula ? encode(r.formula) : new Float32Array(0);
    }
    const data = new Float32Array(
      HEADER +
        fields.length +
        stars.length +
        36 +
        this.encoded.length,
    );
    data.set([
      r.G,
      r.soft,
      r.power,
      r.drag,
      r.range,
      +r.verlet,
      r.fx,
      r.fy,
      r.fz,
      r.limit,
      majorCount(w.data),
      r.expand,
      r.samples === 512 ? 512 : r.samples === 256 ? 256 : 64,
      r.fields.length,
      stars.length,
      r.accretion ?? 0.28,
      r.bound,
      r.size,
      r.elastic,
      r.collision,
      r.merge,
      r.life,
      r.repel,
      r.reach,
      this.encoded.length,
      w.tick,
      r.A,
      r.B,
    ]);
    data.set(fields, HEADER);
    data.set(stars, HEADER + fields.length);
    data.set(r.matrix, HEADER + fields.length + stars.length);
    data.set(this.encoded, HEADER + fields.length + stars.length + 36);
    this.ensureParams(data.byteLength);
    if (this.stages[0] && this.params) {
      const size = w.data.byteLength;
      this.stages = this.pair.map((b, i) =>
        this.bind(
          this.compute,
          [
            b,
            this.pair[1 - i],
            this.params,
            this.links,
            this.grid,
            this.holes,
            this.tally,
            this.meta,
          ],
          size,
        ),
      );
      this.sinks = this.pair.map((b) =>
        this.bind(this.capture, [b, this.params, this.tally, this.holes], size),
      );
      this.preps = this.pair.map((b) =>
        this.bind(this.preparePass, [b, this.params, this.meta], size),
      );
      this.locals = this.pair.map((b) =>
        this.bind(
          this.hash,
          [b, this.params, this.tally, this.links, this.grid, this.meta],
          size,
        ),
      );
      this.collides = this.pair.map((b) =>
        this.bind(
          this.collide,
          [b, this.params, this.tally, this.links, this.grid, this.meta],
          size,
        ),
      );
      this.clocks = this.pair.map((b) =>
        this.bind(this.clock, [b, this.params, this.meta], size),
      );
    }
    this.d.queue.writeBuffer(this.params, 0, data);
    const n = w.data.length / S;
    this.d.queue.writeBuffer(
      this.meta,
      0,
      new Float32Array([Math.max(0.001, r.reach), w.tick, tableSize(n) - 1, 0]),
    );
  }
  private uploadDrawHoles(w: State) {
    const ids = holeIndices(w.data).slice(0, 16);
    const packed = new Uint32Array(1 + ids.length);
    packed[0] = ids.length;
    packed.set(ids, 1);
    this.d.queue.writeBuffer(this.drawHoles, 0, packed);
  }
  async run(w: State, n: number) {
    this.prepare(w);
    this.pack(w);
    let { d } = this,
      r = w.r;
    const holes = holeIndices(w.data).length > 0,
      local = !!(r.life || r.repel || r.collision),
      major = majorCount(w.data);
    d.queue.writeBuffer(this.tally, 0, new Uint32Array([0, 0, 0, 0]));
    const encoder = d.createCommandEncoder();
    let pass = encoder.beginComputePass();
    const groups = Math.ceil(w.data.length / S / 128);
    for (let i = 0; i < n; i++) {
      pass.setPipeline(this.preparePass);
      pass.setBindGroup(0, this.preps[this.active]);
      pass.dispatchWorkgroups(groups);
      if (holes) {
        pass.setPipeline(this.capture);
        pass.setBindGroup(0, this.sinks[this.active]);
        pass.dispatchWorkgroups(1);
      }
      if (local) {
        pass.setPipeline(this.hash);
        pass.setBindGroup(0, this.locals[this.active]);
        pass.dispatchWorkgroups(1);
        if (r.collision) {
          pass.setPipeline(this.collide);
          pass.setBindGroup(0, this.collides[this.active]);
          pass.dispatchWorkgroups(1);
        }
      }
      pass.setPipeline(this.compute);
      pass.setBindGroup(0, this.stages[this.active]);
      pass.dispatchWorkgroups(groups);
      this.active = 1 - this.active;
      pass.setPipeline(this.clock);
      pass.setBindGroup(0, this.clocks[this.active]);
      pass.dispatchWorkgroups(1);
    }
    pass.end();
    const full =
      holes && w.data.byteLength <= 32768 * S * 4
        ? w.data.byteLength
        : 0;
    const bytes = full
      ? full
      : w.preset === SYSTEM
        ? Math.min(major, 32) * S * 4
        : 0;
    const extra = 16;
    if (bytes || holes || local || r.formula) {
      this.primaries ??= d.createBuffer({
        size: 32768 * S * 4 + 16,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      if (bytes)
        encoder.copyBufferToBuffer(
          this.pair[this.active],
          0,
          this.primaries,
          0,
          bytes,
        );
      encoder.copyBufferToBuffer(this.tally, 0, this.primaries, bytes, extra);
    }
    d.queue.submit([encoder.finish()]);
    w.tick += n;
    if (bytes || holes || local || r.formula) {
      const small = this.primaries!;
      const mapSize = bytes + extra;
      await small.mapAsync(GPUMapMode.READ, 0, mapSize);
      const data = small.getMappedRange(0, mapSize);
      if (bytes) w.data.set(new Float32Array(data, 0, bytes / 4));
      const counts = new Uint32Array(data, bytes, 4);
      this.pendingCaptures += counts[0];
      this.pendingHits += counts[1];
      const bad = counts[2];
      small.unmap();
      if (bad) throw Error("公式出现无效数值，检查除零和函数定义域");
    } else await d.queue.onSubmittedWorkDone();
  }
  async sync(w: State) {
    if (this.dirty || !this.read) return;
    const read = this.read,
      encoder = this.d.createCommandEncoder();
    encoder.copyBufferToBuffer(
      this.pair[this.active],
      0,
      read,
      0,
      this.boundSize,
    );
    this.d.queue.submit([encoder.finish()]);
    await read.mapAsync(GPUMapMode.READ, 0, this.boundSize);
    w.data.set(new Float32Array(read.getMappedRange(0, this.boundSize)));
    read.unmap();
    const removed = compact(w);
    if (removed) {
      w.hits += this.pendingHits;
      w.captured = (w.captured ?? 0) + this.pendingCaptures;
      this.reset();
    } else {
      w.hits += this.pendingHits;
      w.captured = (w.captured ?? 0) + this.pendingCaptures;
      this.pendingHits = 0;
      this.pendingCaptures = 0;
    }
  }
  draw(w: State, cam: Camera, heat: number) {
    this.prepare(w);
    this.uploadDrawHoles(w);
    let { d, canvas } = this;
    if (!this.hdr || cam.w !== canvas.width || cam.h !== canvas.height) {
      canvas.width = cam.w;
      canvas.height = cam.h;
      this.hdr?.destroy();
      this.hdr = d.createTexture({
        size: [cam.w, cam.h],
        format: "rgba16float",
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      this.resolve = d.createBindGroup({
        layout: this.tone.getBindGroupLayout(0),
        entries: [{ binding: 2, resource: this.hdr.createView() }],
      });
    }
    const factor =
      (cam.h / 800) ** 0.5 * Math.min(2, ((20000 * S) / w.data.length) ** 0.34);
    d.queue.writeBuffer(
      this.view,
      0,
      new Float32Array([...cam.matrix.elements, cam.w, cam.h, factor, heat]),
    );
    const encoder = d.createCommandEncoder();
    const pass = (
      tex: GPUTexture,
      pipeline: GPURenderPipeline,
      g: GPUBindGroup,
      v: number,
      n: number,
    ) => {
      let p = encoder.beginRenderPass({
        colorAttachments: [
          { view: tex.createView(), loadOp: "clear", storeOp: "store" },
        ],
      });
      p.setPipeline(pipeline);
      p.setBindGroup(0, g);
      p.draw(v, n);
      p.end();
    };
    pass(this.hdr, this.stars, this.views[this.active], 4, w.data.length / S);
    pass(this.ctx.getCurrentTexture(), this.tone, this.resolve!, 3, 1);
    d.queue.submit([encoder.finish()]);
  }
}
