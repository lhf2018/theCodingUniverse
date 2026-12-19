// WebGPU may redact the model. Report the graphics renderer separately.
export function rendererName() {
  const probe = document
    .createElement("canvas")
    .getContext("webgl2", { powerPreference: "high-performance" });
  if (!probe) return "";
  const ext = probe.getExtension("WEBGL_debug_renderer_info");
  const text = ext
    ? String(probe.getParameter(ext.UNMASKED_RENDERER_WEBGL))
    : "";
  probe.getExtension("WEBGL_lose_context")?.loseContext();
  return text.match(/(?:NVIDIA )?GeForce [^(),]+/i)?.[0].trim() || text;
}
export function adapterName(info: GPUAdapterInfo) {
  return (
    [info.vendor, info.architecture, info.description]
      .filter(Boolean)
      .join(" · ") || "浏览器未提供名称"
  );
}
