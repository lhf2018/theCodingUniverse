import accrete from "./accrete.wgsl?raw";
import { holeIndices, majorCount, starIndices, SYSTEM } from "../system";
import { CLOUD, HALO, haloV2 } from "../wonders";
import type { Backend, State } from "../core";
import { S, compact, dt } from "../core";
import type { Camera } from "../renderer/camera";
import { encode } from "../rules/math";
import step from "./step.wgsl?raw";
import tree from "./tree.wgsl?raw";
import { burst, canTear, DEBRIS_AGE, disrupt, disruptions, forge, isDebris } from "../stellar";
import draw from "./draw.wgsl?raw";
import prep from "./prep.wgsl?raw";
import local from "./local.wgsl?raw";

const HEADER = 32;
const READBACK_LIMIT = 32768;
const TREE_LEAVES = 2097152;
const TREE_NODES = 2396745;
const TREE_INTERNAL = 299593;
const TREE_LIST = 262144;
const TREE_SCRATCH =
  1 +
  TREE_LEAVES +
  TREE_INTERNAL +
  2 * (1 + TREE_LIST) +
  2 * (1 + TREE_INTERNAL) +
  1;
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
  treeMeasure: GPUComputePipeline;
  treeMeasurePartial: GPUComputePipeline;
  treeClear: GPUComputePipeline;
  treeClearUsed: GPUComputePipeline;
  treeClearLive: GPUComputePipeline;
  treeResetOcc: GPUComputePipeline;
  treeInsert: GPUComputePipeline;
  treeLeaves: GPUComputePipeline;
  treeCollectLeaves: GPUComputePipeline;
  treeCollectA: GPUComputePipeline;
  treeCollectB: GPUComputePipeline;
  treeReduceA: GPUComputePipeline;
  treeReduceB: GPUComputePipeline;
  treePrefixCount: GPUComputePipeline;
  treePrefixBlocks: GPUComputePipeline;
  treePrefixBlockScan: GPUComputePipeline;
  treePrefixApply: GPUComputePipeline;
  treeScatter: GPUComputePipeline;
  treeRanges: GPUComputePipeline;
  treeAtoms: GPUBuffer;
  treeNodes: GPUBuffer;
  treeHeads: GPUBuffer;
  treeLinks: GPUBuffer;
  treeBounds: GPUBuffer;
  treeOcc: GPUBuffer;
  treeSorted: GPUBuffer;
  treeSortedId: GPUBuffer;
  treeStarts: GPUBuffer;
  treeCursor: GPUBuffer;
  treeScan: GPUBuffer;
  treeScanTmp: GPUBuffer;
  treePartial: GPUBuffer;
  treeBlocks: GPUBuffer;
  treeBinds: GPUBindGroup[] = [];
  private treePrimed = false;
  private treeSpan = 0;
  private forgeWorker?: Worker;
  private forgeBusy = false;
  private forgeToken = 0;
  private forgeBase?: Float32Array;
  private forgeDone?: {
    data: Float32Array;
    next: number;
    made: number;
    token: number;
  };
  private packedParams?: GPUBuffer;
  private packedSize = 0;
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
  private checkInitialTides = true;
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
      size: 96,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.holes = d.createBuffer({ size: 4, usage: storage });
    this.drawHoles = d.createBuffer({ size: 256, usage: storage });
    this.links = d.createBuffer({ size: 4, usage: storage });
    this.grid = d.createBuffer({ size: 16, usage: storage });
    this.meta = d.createBuffer({ size: 16, usage: storage });
    this.treeAtoms = d.createBuffer({ size: TREE_LEAVES * 32, usage: storage });
    this.treeNodes = d.createBuffer({ size: TREE_NODES * 32, usage: storage });
    this.treeHeads = d.createBuffer({ size: TREE_LEAVES * 4, usage: storage });
    this.treeLinks = d.createBuffer({ size: 4, usage: storage });
    this.treeBounds = d.createBuffer({ size: 16, usage: storage });
    this.treeOcc = d.createBuffer({
      size: TREE_SCRATCH * 4,
      usage: storage,
    });
    this.treeSorted = d.createBuffer({ size: 80, usage: storage });
    this.treeSortedId = d.createBuffer({ size: 4, usage: storage });
    this.treeStarts = d.createBuffer({ size: TREE_LEAVES * 4, usage: storage });
    this.treeCursor = d.createBuffer({ size: TREE_LEAVES * 4, usage: storage });
    this.treeScan = d.createBuffer({ size: 4096, usage: storage });
    this.treeScanTmp = d.createBuffer({ size: 4096, usage: storage });
    this.treePartial = d.createBuffer({ size: 256, usage: storage });
    this.treeBlocks = d.createBuffer({ size: 64, usage: storage });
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
    const treeModule = d.createShaderModule({ code: tree });
    const treeLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 7, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 8, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 9, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 10, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 11, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 12, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 13, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
        { binding: 14, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      ],
    });
    const treePipe = (entryPoint: string) =>
      d.createComputePipeline({
        layout: d.createPipelineLayout({ bindGroupLayouts: [treeLayout] }),
        compute: { module: treeModule, entryPoint },
      });
    this.treeMeasure = treePipe("measure");
    this.treeMeasurePartial = treePipe("measurePartial");
    this.treeClear = treePipe("clear");
    this.treeClearUsed = treePipe("clearUsed");
    this.treeClearLive = treePipe("clearLive");
    this.treeResetOcc = treePipe("resetOcc");
    this.treeInsert = treePipe("insert");
    this.treeLeaves = treePipe("leaves");
    this.treeCollectLeaves = treePipe("collectLeaves");
    this.treeCollectA = treePipe("collectA");
    this.treeCollectB = treePipe("collectB");
    this.treeReduceA = treePipe("reduceA");
    this.treeReduceB = treePipe("reduceB");
    this.treePrefixCount = treePipe("prefixCount");
    this.treePrefixBlocks = treePipe("prefixBlocks");
    this.treePrefixBlockScan = treePipe("prefixBlockScan");
    this.treePrefixApply = treePipe("prefixApply");
    this.treeScatter = treePipe("scatter");
    this.treeRanges = treePipe("ranges");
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
    this.primeTree();
  }
  private primeTree() {
    if (this.treePrimed || !this.treeBinds[0]) return;
    const encoder = this.d.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(this.treeClear);
    pass.setBindGroup(0, this.treeBinds[0]);
    pass.dispatchWorkgroups(Math.ceil(Math.max(TREE_NODES, TREE_SCRATCH) / 128));
    pass.end();
    this.d.queue.submit([encoder.finish()]);
    this.treePrimed = true;
    this.treeSpan = 0;
  }
  private treeBind(buffer: GPUBuffer, size: number) {
    return this.d.createBindGroup({
      layout: this.treeInsert.getBindGroupLayout(0),
      entries: [
        buffer,
        this.treeAtoms,
        this.treeNodes,
        this.treeHeads,
        this.treeLinks,
        this.treeBounds,
        this.treeOcc,
        this.treeSorted,
        this.treeSortedId,
        this.treeStarts,
        this.treeCursor,
        this.treeScan,
        this.treeScanTmp,
        this.treePartial,
        this.treeBlocks,
      ].map((item, binding) => ({
        binding,
        resource: {
          buffer: item,
          size: item === buffer ? size : item.size,
        },
      })),
    });
  }
  reset() {
    this.pendingCaptures = 0;
    this.pendingHits = 0;
    this.dirty = true;
    this.checkInitialTides = true;
    this.forgeToken++;
    this.forgeDone = undefined;
    this.forgeBase = undefined;
  }
  private ensureParams(bytes: number) {
    if (bytes <= this.paramBytes) return;
    this.params.destroy();
    this.paramBytes = Math.max(bytes, this.paramBytes * 2);
    this.params = this.d.createBuffer({
      size: this.paramBytes,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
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
    const storage =
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    let grew = false;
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
      grew = true;
    }
    const indexBytes = Math.max(4, n * 4);
    if (this.holes.size < indexBytes) {
      this.holes.destroy();
      this.links.destroy();
      this.treeLinks.destroy();
      this.holes = d.createBuffer({ size: indexBytes, usage: storage });
      this.links = d.createBuffer({ size: indexBytes, usage: storage });
      this.treeLinks = d.createBuffer({ size: indexBytes, usage: storage });
      grew = true;
    }
    if (this.grid.size < table * 16) {
      this.grid.destroy();
      this.grid = d.createBuffer({ size: table * 16, usage: storage });
      grew = true;
    }
    const holeBytes = Math.max(256, (2 + Math.min(n, 256)) * 4);
    if (this.drawHoles.size < holeBytes) {
      this.drawHoles.destroy();
      this.drawHoles = d.createBuffer({ size: holeBytes, usage: storage });
      grew = true;
    }
    if (this.treeSorted.size < size) {
      this.treeSorted.destroy();
      this.treeSortedId.destroy();
      this.treeSorted = d.createBuffer({ size, usage: storage });
      this.treeSortedId = d.createBuffer({
        size: Math.max(4, n * 4),
        usage: storage,
      });
      grew = true;
    }
    const scanBytes = Math.max(4096, n * 4);
    if (this.treeScan.size < scanBytes) {
      this.treeScan.destroy();
      this.treeScanTmp.destroy();
      this.treePartial.destroy();
      this.treeBlocks.destroy();
      this.treeScan = d.createBuffer({ size: scanBytes, usage: storage });
      this.treeScanTmp = d.createBuffer({ size: scanBytes, usage: storage });
      this.treePartial = d.createBuffer({
        size: Math.max(256, Math.ceil(n / 128) * 32),
        usage: storage,
      });
      this.treeBlocks = d.createBuffer({
        size: Math.max(64, Math.ceil(n / 256) * 4),
        usage: storage,
      });
      grew = true;
    }
    if (this.boundSize !== size || this.table !== table || grew || !this.stages[0]) {
      this.boundSize = size;
      this.table = table;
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
            this.treeNodes,
            this.treeBounds,
            this.treeSorted,
            this.treeSortedId,
          ],
          size,
        ),
      );
      this.treeBinds = this.pair.map((b) => this.treeBind(b, size));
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
  private pack(w: State, stars: number[]) {
    const r = w.r,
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
      0,
      r.coulomb ?? 0,
      w.preset === HALO ? r.halo * haloV2 : 0,
      r.jets ?? 1,
    ]);
    const count = w.data.length / S;
    const samples = r.samples === 512 ? 512 : r.samples === 256 ? 256 : 64;
    data[28] =
      count > samples * 8 && !r.formula && r.power === 2 && r.G !== 0 ? 1 : 0;
    data.set(fields, HEADER);
    data.set(stars, HEADER + fields.length);
    data.set(r.matrix, HEADER + fields.length + stars.length);
    data.set(this.encoded, HEADER + fields.length + stars.length + 36);
    this.ensureParams(data.byteLength);
    if (
      this.stages[0] &&
      this.params &&
      (this.packedParams !== this.params || this.packedSize !== w.data.byteLength)
    ) {
      const size = w.data.byteLength;
      this.packedParams = this.params;
      this.packedSize = size;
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
            this.treeNodes,
            this.treeBounds,
            this.treeSorted,
            this.treeSortedId,
          ],
          size,
        ),
      );
      this.treeBinds = this.pair.map((b) => this.treeBind(b, size));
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
    const planets: number[] = [];
    if (w.preset === SYSTEM || w.preset === 13)
      for (let i = 0; i < (w.preset === SYSTEM ? Math.min(w.data.length, 32 * S) : w.data.length) && planets.length < 32; i += S)
        if (w.data[i + 19] >= 3 && w.data[i + 19] <= 26 && w.data[i + 3] > 0)
          planets.push(i / S);
    const packed = new Uint32Array(2 + ids.length + planets.length);
    packed[0] = ids.length;
    packed.set(ids, 1);
    packed[1 + ids.length] = planets.length;
    packed.set(planets, 2 + ids.length);
    this.d.queue.writeBuffer(this.drawHoles, 0, packed);
  }
  async run(w: State, n: number) {
    while (n > 0) {
      let stars = starIndices(w.data);
      // A freshly placed hole can already have a planet inside its Roche limit.
      if (this.checkInitialTides) {
        this.checkInitialTides = false;
        if (disrupt(w, disruptions(w, stars))) {
          this.dirty = true;
          stars = starIndices(w.data);
        }
      }
      const a = w.data;
      const holes = stars.filter(j => a[j * S + 19] === 2 && a[j * S + 3] > 0);
      const tidal = holes.length > 0 && stars.some(j => canTear(a[j * S + 19]));
      // If a body could reach the capture sphere within this batch, inspect
      // each step before the next capture pass can remove it.
      let steps = n;
      if (tidal && n > 1) {
        const travel = 2 * (w.r.limit || Infinity) * n * dt;
        if (stars.some(j => {
          const i = j * S;
          if (!canTear(a[i + 19]) || a[i + 3] <= 0) return false;
          return holes.some(id => {
            const h = id * S;
            return Math.hypot(a[i] - a[h], a[i + 1] - a[h + 1], a[i + 2] - a[h + 2])
              <= a[h + 7] + travel;
          });
        })) steps = 1;
      }
      await this.batch(w, steps, stars, holes, tidal);
      n -= steps;
    }
  }
  private async batch(w: State, n: number, stars: number[], holeIds: number[], tidal: boolean) {
    this.prepare(w);
    this.pack(w, stars);
    let { d } = this,
      r = w.r;
    const holes = holeIds.length > 0,
      local = !!(r.life || r.repel || r.collision),
      major = majorCount(w.data);
    d.queue.writeBuffer(this.tally, 0, new Uint32Array([0, 0, 0, 0]));
    const encoder = d.createCommandEncoder();
    let pass = encoder.beginComputePass();
    const live = w.data.length / S;
    const groups = Math.ceil(live / 128);
    this.treeSpan = Math.max(this.treeSpan, live);
    const clearGroups = Math.ceil(this.treeSpan / 128);
    const liveGroups = Math.ceil(
      Math.min(TREE_INTERNAL, this.treeSpan * 7) / 128,
    );
    for (let i = 0; i < n; i++) {
      pass.setPipeline(this.preparePass);
      pass.setBindGroup(0, this.preps[this.active]);
      pass.dispatchWorkgroups(groups);
      if (holes) {
        pass.setPipeline(this.capture);
        pass.setBindGroup(0, this.sinks[this.active]);
        pass.dispatchWorkgroups(1);
      }
      if (w.r.G !== 0 && w.r.formula === "" && w.r.power === 2 && w.data.length / S > (w.r.samples === 512 ? 512 : w.r.samples === 256 ? 256 : 64) * 8) {
        if (!this.treePrimed) this.primeTree();
        const bind = this.treeBinds[this.active];
        const scanGroups = Math.ceil(Math.max(1, live) / 256);
        pass.setPipeline(this.treeMeasurePartial);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeMeasure);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(1);
        pass.setPipeline(this.treeClearUsed);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(clearGroups);
        pass.setPipeline(this.treeClearLive);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(liveGroups);
        pass.setPipeline(this.treeResetOcc);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(1);
        pass.setPipeline(this.treeInsert);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeLeaves);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treePrefixCount);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(scanGroups);
        pass.setPipeline(this.treePrefixBlocks);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(scanGroups);
        pass.setPipeline(this.treePrefixBlockScan);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(1);
        pass.setPipeline(this.treePrefixApply);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(scanGroups);
        pass.setPipeline(this.treeScatter);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeRanges);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(clearGroups);
        pass.setPipeline(this.treeCollectLeaves);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(clearGroups);
        pass.setPipeline(this.treeReduceA);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeCollectA);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeReduceB);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeCollectB);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeReduceA);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeCollectA);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeReduceB);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeCollectB);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeReduceA);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeCollectA);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeReduceB);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeCollectB);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(this.treeReduceA);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(groups);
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
    // Meshes, trails and Roche crossings need current positions, not the
    // ~400 ms diagnostics snapshot. Keep large worlds on sparse readback.
    const trails = holes && w.ruptures?.some(e => (w.tick - e.tick) * dt < -DEBRIS_AGE);
    const full = live <= READBACK_LIMIT && (tidal || trails);
    const ids = full ? [] : tidal ? stars.slice(0, READBACK_LIMIT) : holeIds.slice(0, 16);
    if (!full && trails) {
      for (let i = 0; i < w.data.length && ids.length < READBACK_LIMIT; i += S)
        if (isDebris(w.data, i)) ids.push(i / S);
    }
    const bytes = full ? w.data.byteLength : ids.length
      ? ids.length * S * 4
      : w.preset === SYSTEM
        ? Math.min(major, 32) * S * 4
        : 0;
    const extra = 16;
    if (bytes || holes || local || r.formula) {
      this.primaries ??= d.createBuffer({
        size: READBACK_LIMIT * S * 4 + 16,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      if (ids.length)
        ids.forEach((id, i) =>
          encoder.copyBufferToBuffer(
            this.pair[this.active],
            id * S * 4,
            this.primaries!,
            i * S * 4,
            S * 4,
          ),
        );
      else if (bytes)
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
      if (ids.length) {
        const src = new Float32Array(data, 0, ids.length * S);
        ids.forEach((id, i) =>
          w.data.set(src.subarray(i * S, i * S + S), id * S),
        );
      } else if (bytes) w.data.set(new Float32Array(data, 0, bytes / 4));
      const counts = new Uint32Array(data, bytes, 4);
      this.pendingCaptures += counts[0];
      this.pendingHits += counts[1];
      const bad = counts[2];
      small.unmap();
      if (bad) throw Error("公式出现无效数值，检查除零和函数定义域");
      if (tidal) {
        const born = disruptions(w, stars);
        if (born.length) {
          // Never upload stale background particles after changing the array size.
          if (!full) await this.sync(w, true);
          else {
            disrupt(w, born);
            compact(w);
            this.commitCounts(w);
            this.reset();
          }
        }
      }
    } else await d.queue.onSubmittedWorkDone();
  }
  private startForge(w: State) {
    if ((w.r.forge ?? 0) <= 0 || this.forgeBusy) return;
    const worker = (this.forgeWorker ??= new Worker(
      new URL("../forge.worker.ts", import.meta.url),
      { type: "module" },
    ));
    const data = w.data.slice();
    const token = this.forgeToken;
    this.forgeBusy = true;
    this.forgeBase = data.slice();
    worker.onmessage = ({ data: msg }) => {
      this.forgeBusy = false;
      if (typeof msg === "string" || token !== this.forgeToken) return;
      this.forgeDone = { ...msg, token };
    };
    worker.onerror = () => {
      this.forgeBusy = false;
    };
    worker.postMessage(
      { data, next: w.next, r: { forge: w.r.forge } },
      [data.buffer],
    );
  }
  pollForge(w: State) {
    const done = this.forgeDone,
      base = this.forgeBase;
    if (!done || !base || done.token !== this.forgeToken) return 0;
    this.forgeDone = undefined;
    this.forgeBase = undefined;
    if (!done.made) return 0;
    const before = new Map<number, number>();
    for (let i = 0; i < base.length; i += S) before.set(base[i + 15], i);
    const after = new Map<number, number>();
    for (let i = 0; i < done.data.length; i += S)
      after.set(done.data[i + 15], i);
    let changed = 0;
    for (let i = 0; i < w.data.length; i += S) {
      const id = w.data[i + 15],
        src = before.get(id);
      if (src === undefined) continue;
      const dest = after.get(id);
      if (dest === undefined) {
        w.data[i + 3] = 0;
        changed++;
        continue;
      }
      if (
        done.data[dest + 3] === base[src + 3] &&
        done.data[dest + 19] === base[src + 19]
      )
        continue;
      w.data[i + 3] = done.data[dest + 3];
      w.data[i + 4] = done.data[dest + 4];
      w.data[i + 5] = done.data[dest + 5];
      w.data[i + 6] = done.data[dest + 6];
      w.data[i + 7] = done.data[dest + 7];
      w.data[i + 13] = done.data[dest + 13];
      w.data[i + 16] = done.data[dest + 16];
      w.data[i + 17] = done.data[dest + 17];
      w.data[i + 18] = done.data[dest + 18];
      w.data[i + 19] = done.data[dest + 19];
      changed++;
    }
    if (changed) {
      compact(w);
      w.next = Math.max(w.next, done.next);
      this.reset();
    }
    return changed ? done.made : 0;
  }
  private commitCounts(w: State) {
    w.hits += this.pendingHits;
    w.captured = (w.captured ?? 0) + this.pendingCaptures;
    this.pendingHits = this.pendingCaptures = 0;
  }
  async sync(w: State, checkTides = false) {
    if (this.dirty || !this.read || !this.boundSize) return;
    if (this.boundSize !== w.data.byteLength) return;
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
    const incoming = new Float32Array(read.getMappedRange(0, this.boundSize));
    w.data.set(incoming);
    read.unmap();
    this.commitCounts(w);
    const removed = compact(w);
    const torn = (checkTides ? disrupt(w) : 0) + burst(w) + this.pollForge(w);
    if (removed || torn) this.reset();
    this.startForge(w);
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
      new Float32Array([...cam.matrix.elements, cam.w, cam.h, factor, heat, +(w.preset===CLOUD)]),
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
