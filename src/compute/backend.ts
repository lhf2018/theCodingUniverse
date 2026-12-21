import { adapterName } from "./device";
import type { State, Backend } from "../core";
import { GPU } from "./gpu";
export class CPU implements Backend {
  label = "CPU Worker";
  private worker?: Worker;
  async sync() {}
  reset() {}
  run(w: State, n: number) {
    const worker = (this.worker ??= new Worker(
      new URL("./worker.ts", import.meta.url),
      { type: "module" },
    ));
    return new Promise<void>((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (typeof data === "string") return reject(Error(data));
        w.tick = data.tick;
        w.data = data.data;
        w.next = data.next;
        w.ruptures = data.ruptures;
        w.hits = data.hits;
        w.captured = data.captured;
        w.transits = data.transits;
        resolve();
      };
      worker.onerror = reject;
      worker.postMessage({ w, n });
    });
  }
}
export const forceCPU = new URLSearchParams(location.search).has("cpu");
export async function setup(canvas: HTMLCanvasElement) {
  if (forceCPU) return;
  try {
    let adapter = await navigator.gpu?.requestAdapter();
    if (!adapter || adapter.info.isFallbackAdapter) return;
    const storageLimit = adapter.limits.maxStorageBuffersPerShaderStage;
    let device = await adapter.requestDevice(
      storageLimit > 8
        ? {
            requiredLimits: {
              maxStorageBuffersPerShaderStage: Math.min(storageLimit, 16),
            },
          }
        : undefined,
    );
    device.pushErrorScope("validation");
    let gpu = new GPU(device, canvas, adapterName(adapter.info));
    let error = await device.popErrorScope();
    if (error) throw Error(error.message);
    return gpu;
  } catch (e) {
    console.warn("WebGPU 不可用", e);
  }
}
