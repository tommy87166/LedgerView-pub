import { describe, expect, it } from 'vitest';
import { gzipSync } from 'node:zlib';
import { gunzipStream, maybeGunzip } from './db';

function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

describe('gunzipStream', () => {
  it('還原 gzip 內容 byte-exact', async () => {
    const original = new TextEncoder().encode('明細帳 ledger 測試 0123456789'.repeat(500));
    const gz = new Uint8Array(gzipSync(original, { level: 9 }));
    const back = new Uint8Array(await gunzipStream(streamOf(gz)));
    expect(back.length).toBe(original.length);
    expect(back).toEqual(original);
  });

  it('還原帶有 wasm magic 的位元組（模擬 wasm 標頭）', async () => {
    const fakeWasm = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 1, 2, 3]);
    const gz = new Uint8Array(gzipSync(fakeWasm));
    const back = new Uint8Array(await gunzipStream(streamOf(gz)));
    expect([back[0], back[1], back[2], back[3]]).toEqual([0x00, 0x61, 0x73, 0x6d]);
    expect(back).toEqual(fakeWasm);
  });
});

describe('maybeGunzip', () => {
  it('輸入為 gzip（1f 8b）時解壓還原', async () => {
    const fakeWasm = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 7, 8, 9]);
    const gz = new Uint8Array(gzipSync(fakeWasm));
    expect(gz[0]).toBe(0x1f); // 確認測資確實是 gzip
    expect(gz[1]).toBe(0x8b);
    const out = await maybeGunzip(gz);
    expect(out).toEqual(fakeWasm);
  });

  it('輸入已是 wasm（伺服器已透明解壓）時原樣回傳、不丟錯', async () => {
    // 模擬 dev server 對 .wasm.gz 加 Content-Encoding: gzip → 瀏覽器先解壓 → 拿到 wasm 位元組。
    // 直接餵 DecompressionStream 會丟「Failed to Decode Data.」；maybeGunzip 應跳過解壓。
    const alreadyWasm = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 1, 2, 3, 4]);
    const out = await maybeGunzip(alreadyWasm);
    expect(out).toBe(alreadyWasm); // 同一參考，未經處理
    expect([out[0], out[1], out[2], out[3]]).toEqual([0x00, 0x61, 0x73, 0x6d]);
  });
});
