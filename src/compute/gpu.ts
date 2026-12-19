import accrete from "./accrete.wgsl?raw";
import { majorCount, SYSTEM } from "../system";
import type { Backend, State } from "../core";
import { S, compact } from "../core";
import type { Camera } from "../renderer/camera";
import step from "./step.wgsl?raw";
import draw from "./draw.wgsl?raw";
export class GPU implements Backend {
  label = "WebGPU";
  pair: GPUBuffer[] = [];
  stages: GPUBindGroup[] = [];
  views: GPUBindGroup[] = [];
  compute: GPUComputePipeline;
  private tally: GPUBuffer;
  pendingCaptures = 0;
  capture: GPUComputePipeline;
  sinks: GPUBindGroup[] = [];
  stars: GPURenderPipeline;
  tone: GPURenderPipeline;
  ctx: GPUCanvasContext;
  params: GPUBuffer;
  view: GPUBuffer;
  read?: GPUBuffer;
  hdr?: GPUTexture;
  resolve?: GPUBindGroup;
  primaries?: GPUBuffer;
  private boundSize = 0;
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
    this.tally = d.createBuffer({
      size: 4,
      usage:
        GPUBufferUsage.STORAGE |
        GPUBufferUsage.COPY_SRC |
        GPUBufferUsage.COPY_DST,
    });
    this.params = d.createBuffer({
      size: (16 + 32 * 12) * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.view = d.createBuffer({
      size: 80,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.compute = d.createComputePipeline({
      layout: "auto",
      compute: {
        module: d.createShaderModule({ code: step }),
        entryPoint: "main",
      },
    });
    this.capture = d.createComputePipeline({
      layout: "auto",
      compute: {
        module: d.createShaderModule({ code: accrete }),
        entryPoint: "capture",
      },
    });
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
    this.dirty = true;
  }
  prepare(w: State) {
    let { d } = this,
      size = w.data.byteLength;
    // Reuse capacity as the disk shrinks. Bind only the live prefix so
    // arrayLength() and the count of sampled gravity sources remain correct.
    if (this.boundSize !== size) {
      this.boundSize = size;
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
      const group = (
        pipeline: GPUComputePipeline | GPURenderPipeline,
        buffers: GPUBuffer[],
      ) =>
        d.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: buffers.map((buffer, binding) => ({
            binding,
            resource: {
              buffer,
              size: this.pair.includes(buffer) ? size : buffer.size,
            },
          })),
        });
      this.stages = this.pair.map((b, i) =>
        group(this.compute, [b, this.pair[1 - i], this.params]),
      );
      this.sinks = this.pair.map((b) =>
        group(this.capture, [b, this.params, this.tally]),
      );
      this.views = this.pair.map((b) => group(this.stars, [b, this.view]));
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
  async run(w: State, n: number) {
    this.prepare(w);
    let { d } = this,
      r = w.r;
    const major = majorCount(w.data),
      fields = r.fields.map((f) => [
        ...f.p,
        f.r,
        ...f.axis,
        f.k,
        f.kind === "gravity" ? 1 : f.kind === "vortex" ? 2 : 3,
        0,
        0,
        0,
      ]);
    d.queue.writeBuffer(
      this.params,
      0,
      new Float32Array([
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
        major,
        r.expand,
        r.samples === 512 ? 512 : r.samples === 256 ? 256 : 64,
        fields.length,
        +(w.data[19] === 2),
        r.accretion ?? 0.28,
        ...fields.flat(),
      ]),
    );
    const encoder = d.createCommandEncoder();
    const hole = w.data[19] === 2;
    if (hole) encoder.clearBuffer(this.tally);
    let pass = encoder.beginComputePass();
    for (let i = 0; i < n; i++) {
      if (hole) {
        pass.setPipeline(this.capture);
        pass.setBindGroup(0, this.sinks[this.active]);
        pass.dispatchWorkgroups(1);
      }
      pass.setPipeline(this.compute);
      pass.setBindGroup(0, this.stages[this.active]);
      pass.dispatchWorkgroups(Math.ceil(w.data.length / S / 128));
      this.active = 1 - this.active;
    }
    pass.end();
    // Keep the few resolved bodies in sync for the surface pass and tracking.
    const bytes = hole
      ? Math.min(192 * S * 4, w.data.byteLength)
      : w.preset === SYSTEM
        ? Math.min(major, 32) * S * 4
        : 0;
    if (bytes) {
      this.primaries ??= d.createBuffer({
        size: 192 * S * 4 + 4,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      if (hole)
        encoder.copyBufferToBuffer(this.tally, 0, this.primaries, bytes, 4);
      encoder.copyBufferToBuffer(
        this.pair[this.active],
        0,
        this.primaries,
        0,
        bytes,
      );
    }
    d.queue.submit([encoder.finish()]);
    w.tick += n;
    if (bytes) {
      const small = this.primaries!;
      await small.mapAsync(GPUMapMode.READ, 0, bytes + (hole ? 4 : 0));
      const data = small.getMappedRange(0, bytes + (hole ? 4 : 0));
      w.data.set(new Float32Array(data, 0, bytes / 4));
      if (hole) this.pendingCaptures += new Uint32Array(data, bytes, 1)[0];
      small.unmap();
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
    if (w.data[19] === 2) {
      const removed = compact(w);
      if (removed) {
        w.hits += removed;
        w.captured = (w.captured ?? 0) + removed;
        this.reset();
      }
    }
  }
  draw(w: State, cam: Camera, heat: number) {
    this.prepare(w);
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
