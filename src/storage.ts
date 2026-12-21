import { S, defaults, type State } from "./core";
import { create, names } from "./presets";
import type { Engine } from "./engine";
import { click, popup, toast, $ } from "./ui";
import { shareURL } from "./share";
import { validWonderRules } from "./wonders";
import { compile } from "./rules/math";
export function storage(e: Engine, restore: (w: State) => void) {
  const db = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("Genesis", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("world");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  async function access(key: string, w?: State) {
    const tx = (await db).transaction("world", w ? "readwrite" : "readonly"),
      table = tx.objectStore("world");
    return new Promise<State>((resolve, reject) => {
      const op = w ? table.put(w, key) : table.get(key);
      tx.oncomplete = () => resolve(op.result as State);
      tx.onabort = () => reject(tx.error);
    });
  }
  function save(key: string) {
    e.act(async () => {
      try {
        await access(key, e.w);
        if (key === "manual") toast("完整状态已保存");
      } catch {
        toast("本地存档失败，请检查存储空间");
      }
    }, false);
  }
  async function read(key: string) {
    try {
      const w = await access(key);
      if (!w) return toast("没有找到该存档");
      e.act(() => restore(w), true);
    } catch {
      toast("无法打开存档");
    }
  }
  let saved = -1;
  setInterval(() => {
    if (saved !== e.w.tick) {
      saved = e.w.tick;
      save("auto");
    }
  }, 30000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) save("auto");
  });
  function download(blob: Blob, ext: string) {
    let a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Genesis-" + e.w.tick + "." + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function exportData(full: boolean) {
    e.act(() => {
      const { data, ...meta } = e.w,
        header = JSON.stringify({ ...meta, n: data.length / S, version: 1 });
      if (!full) return download(new Blob([header]), "json");
      const h = new TextEncoder().encode(header);
      download(
        new Blob([
          new Uint32Array([h.length]),
          h,
          data as Float32Array<ArrayBuffer>,
        ]),
        "genesis",
      );
    });
  }
  async function importData(file: File) {
    try {
      if (file.size > 130e6) throw Error();
      let binary = file.name.endsWith(".genesis"),
        buf = await file.arrayBuffer(),
        len = binary ? new DataView(buf).getUint32(0, true) : buf.byteLength;
      const meta = JSON.parse(
        new TextDecoder().decode(new Uint8Array(buf, binary ? 4 : 0, len)),
      );
      let { r, n, preset, seed } = meta;
      r = { ...defaults(), ...r };
      if (
        meta.version !== 1 ||
        !Number.isInteger(n) ||
        n < 0 ||
        n > 1500000 ||
        !Number.isInteger(preset) ||
        !names[preset] ||
        !Number.isInteger(seed)
      )
        throw Error();
      for (let [k, v] of Object.entries(defaults()))
        if (
          typeof r[k] !== typeof v ||
          (typeof v === "number" && !Number.isFinite(r[k]))
        )
          throw Error();
      if (
        !validWonderRules(r) ||
        !Array.isArray(r.matrix) ||
        r.matrix.length !== 36 ||
        !r.matrix.every(Number.isFinite) ||
        !Array.isArray(r.fields) ||
        r.size <= 0 ||
        r.reach <= 0
      )
        throw Error();
      for (let f of r.fields)
        if (
          !["vortex", "gravity", "freeze"].includes(f.kind) ||
          ![...f.p, ...f.axis, f.r, f.k].every(Number.isFinite) ||
          f.p.length !== 3 ||
          f.axis.length !== 3
        )
          throw Error();
      if (
        r.accretion !== undefined &&
        !(Number.isFinite(r.accretion) && r.accretion >= 0 && r.accretion <= 2)
      )
        throw Error();
      if (r.formula) compile(r.formula);
      if (r.samples !== undefined && ![64, 256, 512].includes(r.samples))
        throw Error();
      const w = create(preset, Math.max(n, 3), seed);
      w.r = r;
      if (binary) {
        const a = new Float32Array(buf.slice(4 + len));
        if (
          a.length !== n * S ||
          !a.every(Number.isFinite) ||
          ![meta.tick, meta.next, meta.hits].every(Number.isSafeInteger)
        )
          throw Error();
        for (let i = 0; i < a.length; i += S)
          if (
            a[i + 3] <= 0 ||
            a[i + 11] < 0 ||
            a[i + 11] > 5 ||
            !Number.isInteger(a[i + 11])
          )
            throw Error();
        w.data = a;
        w.tick = meta.tick;
        w.hits = meta.hits;
        if (Number.isSafeInteger(meta.captured)) w.captured = meta.captured;
        if (Number.isSafeInteger(meta.transits)) w.transits = meta.transits;
        w.next = meta.next;
      }
      e.act(() => restore(w), true);
    } catch {
      toast("文件格式或物理参数无效");
    }
  }
  let recorder: MediaRecorder | undefined,
    shot = false;
  const surface = document.createElement("canvas"),
    ctx = surface.getContext("2d")!;
  function capture() {
    if (!shot && recorder?.state !== "recording") return;
    if (surface.width !== innerWidth || surface.height !== innerHeight) {
      surface.width = innerWidth;
      surface.height = innerHeight;
    }
    ctx.fillStyle = "#03060d";
    ctx.fillRect(0, 0, innerWidth, innerHeight);
    for (let c of document.querySelectorAll<HTMLCanvasElement>("#space canvas"))
      if (!c.hidden) {
        let rect = c.getBoundingClientRect();
        if (rect.width)
          ctx.drawImage(c, rect.x, rect.y, rect.width, rect.height);
      }
    if (shot) {
      shot = false;
      surface.toBlob((b) => {
        if (b) download(b, "png");
      });
    }
  }
  click("shot", () => (shot = true));
  click("file", () => {
    popup(
      "存档与分享",
        '<button id="save">手动存档</button><button id="read">读取存档</button><button id="auto">恢复自动存档</button><hr><button id="share">复制分享链接</button><button id="binary">导出完整宇宙</button><button id="json">导出实验规则</button><button id="import">导入文件</button><input hidden id="upload" type="file" accept=".json,.genesis"><hr><button id="video">' +
        (recorder?.state === "recording" ? "停止并下载" : "录制视频") +
        "</button><p>每 30 秒自动保存。完整存档包含粒子、规则和随机种子，JSON 规则从初始条件重新生成。</p>",
    );
    click("save", () => save("manual"));
    click("share", () => {
      const url = shareURL(e);
      navigator.clipboard?.writeText(url).then(
        () => toast("分享链接已复制"),
        () => toast(url),
      );
      history.replaceState(null, "", url);
    });
    click("read", () => read("manual"));
    click("auto", () => read("auto"));
    click("binary", () => exportData(true));
    click("json", () => exportData(false));
    click("import", () => $("upload").click());
    $("upload").onchange = () => {
      let f = $<HTMLInputElement>("upload").files?.[0];
      if (f) importData(f);
    };
    click("video", () => {
      if (recorder?.state === "recording") {
        recorder.stop();
        $("file").classList.remove("on");
        $("pop").hidden = true;
        return;
      }
      if (!window.MediaRecorder) return toast("浏览器不支持视频录制");
      surface.width = innerWidth;
      surface.height = innerHeight;
      let stream = surface.captureStream(30),
        chunks: Blob[] = [];
      recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
      recorder.ondataavailable = (m) => chunks.push(m.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        download(new Blob(chunks, { type: "video/webm" }), "webm");
      };
      recorder.start(1000);
      $("file").classList.add("on");
      $("pop").hidden = true;
      toast("正在录制 · 在存档菜单中停止");
    });
  });
  return capture;
}
