import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { expect, describe, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc");

// The module does not expose its memory, so capture it on instantiation.
let memory;
const instantiate = WebAssembly.instantiate;
WebAssembly.instantiate = async (...args) => {
  const result = await instantiate.apply(WebAssembly, args);
  const { exports } = result.instance ?? result;
  memory = Object.values(exports).find((e) => e instanceof WebAssembly.Memory);
  return result;
};
const hb = await import("../dist/index.mjs");
WebAssembly.instantiate = instantiate;

describe("Memory", function () {
  // Pad the font so that each leaked copy takes 4 MiB.
  const data = new Uint8Array(4 * 1024 * 1024);
  data.set(
    fs.readFileSync(path.join(__dirname, "fonts/noto/NotoSans-Regular.ttf")),
  );

  function useFont(callback) {
    const face = new hb.Face(new hb.Blob(data));
    callback(face, new hb.Font(face));
  }

  async function heapGrowth(callback) {
    let start;
    for (let i = 0; i < 25; i++) {
      // Let the heap reach its working size first.
      if (i == 5) start = memory.buffer.byteLength;
      useFont(callback);
      gc();
      // Finalizers run in a later task.
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    return memory.buffer.byteLength - start;
  }

  it("referenceTable does not keep the font data alive", async function () {
    const growth = await heapGrowth((face) => face.referenceTable("hhea"));
    expect(growth).to.be.below(5 * data.length);
  });

  it("subFont does not keep the font data alive", async function () {
    const growth = await heapGrowth((_face, font) => font.subFont());
    expect(growth).to.be.below(5 * data.length);
  });
});
