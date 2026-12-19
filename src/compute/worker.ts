import { advance } from "../physics";
self.onmessage = (e) => {
  const { w, n } = e.data;
  try {
    advance(w, n);
    self.postMessage(w, { transfer: [w.data.buffer] });
  } catch (err) {
    self.postMessage(String(err));
  }
};
