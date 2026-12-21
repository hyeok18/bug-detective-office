// 파이썬(Pyodide)을 화면과 따로 돌리는 일꾼 (모듈 워커).
// 무한 반복 코드가 화면을 멈추지 않게 하려고 Web Worker 안에서 실행한다.
import { loadPyodide } from "./vendor/pyodide/pyodide.mjs";

let apiFn = null;

const ready = (async () => {
  const py = await loadPyodide({ indexURL: new URL("./vendor/pyodide/", import.meta.url).href });
  const src = await (await fetch(new URL("./engine/detective.py", import.meta.url))).text();
  py.FS.writeFile("/home/pyodide/detective.py", src);
  py.runPython("import sys; sys.path.insert(0, '/home/pyodide'); import detective");
  apiFn = py.globals.get("detective").api;
  self.postMessage({ type: "ready" });
})().catch((e) => {
  self.postMessage({ type: "fatal", message: String(e) });
});

self.onmessage = async (ev) => {
  const { id, req } = ev.data;
  try {
    await ready;
    const out = apiFn(JSON.stringify(req));
    self.postMessage({ type: "result", id, data: JSON.parse(out) });
  } catch (e) {
    self.postMessage({ type: "result", id, error: String(e) });
  }
};
