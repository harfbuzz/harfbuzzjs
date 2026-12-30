import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, describe, it } from "vitest";
import * as hb from "../dist/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const {
  instance: { exports },
} = await WebAssembly.instantiate(
  fs.readFileSync(path.join(__dirname, "../dist/harfbuzz-subset.wasm")),
);

function subset(fontPath, codepoint) {
  const font = fs.readFileSync(path.join(__dirname, fontPath));
  const heapu8 = new Uint8Array(exports.memory.buffer);
  const fontBuffer = exports.malloc(font.byteLength);
  heapu8.set(font, fontBuffer);

  const blob = exports.hb_blob_create(
    fontBuffer,
    font.byteLength,
    2 /*HB_MEMORY_MODE_WRITABLE*/,
    0,
    0,
  );
  const face = exports.hb_face_create(blob, 0);
  exports.hb_blob_destroy(blob);

  const input = exports.hb_subset_input_create_or_fail();
  exports.hb_set_add(exports.hb_subset_input_unicode_set(input), codepoint);
  const result = exports.hb_subset_or_fail(face, input);
  exports.hb_subset_input_destroy(input);
  expect(result).to.not.equal(0);

  const resultBlob = exports.hb_face_reference_blob(result);
  const offset = exports.hb_blob_get_data(resultBlob, 0);
  const length = exports.hb_blob_get_length(resultBlob);
  const data = heapu8.slice(offset, offset + length);

  exports.hb_blob_destroy(resultBlob);
  exports.hb_face_destroy(result);
  exports.hb_face_destroy(face);
  exports.free(fontBuffer);

  return new hb.Face(new hb.Blob(data.buffer));
}

describe("Subset", function () {
  it("keeps COLR and CPAL tables", function () {
    const font = "fonts/test_glyphs-glyf_colr_1.ttf";
    const v0 = subset(font, 0xf0e00);
    expect(v0.hasColorLayers()).to.equal(true);
    expect(v0.hasColorPalettes()).to.equal(true);

    const v1 = subset(font, 0xf0100);
    expect(v1.hasColorPaint()).to.equal(true);
    expect(v1.hasColorPalettes()).to.equal(true);
  });

  it("keeps CBDT and CBLC tables", function () {
    const face = subset("fonts/chromacheck-cbdt.ttf", 0xe903);
    expect(face.referenceTable("CBDT")).to.not.be.undefined;
    expect(face.referenceTable("CBLC")).to.not.be.undefined;
  });
});
