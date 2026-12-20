import { forge } from "./stellar";
import type { State } from "./core";

self.onmessage = (event: MessageEvent<State>) => {
  const w = event.data;
  try {
    const made = forge(w);
    self.postMessage({ data: w.data, next: w.next, made }, { transfer: [w.data.buffer] });
  } catch (err) {
    self.postMessage(String(err));
  }
};
