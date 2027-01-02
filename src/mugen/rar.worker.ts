import { createExtractorFromData } from 'node-unrar-js/esm/index.esm';
import wasm from 'node-unrar-js/esm/js/unrar.wasm?url';
self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    const response = await fetch(wasm);
    if (!response.ok) throw Error('RAR decoder could not load. Check the deployed assets folder.');
    const reader = await createExtractorFromData({
      data: await data.arrayBuffer(),
      wasmBinary: await response.arrayBuffer(),
    });
    const { arcHeader, fileHeaders } = reader.getFileList();
    if (arcHeader.flags.volume) throw Error('Extract multi-part RAR files first.');
    const wanted = new Set<string>();
    let size = 0;
    for (const entry of fileHeaders) {
      if (
        entry.flags.directory ||
        !/\.(air|sff|def|act|snd|cns|cmd|st|png|pcx|txt)$/i.test(entry.name) ||
        entry.name.includes('__MACOSX')
      )
        continue;
      if (entry.flags.encrypted) throw Error('Extract password-protected RAR files first.');
      size += entry.unpSize;
      if (size > 512 * 1024 * 1024)
        throw Error('For archives over 512 MiB of character data, select individual files.');
      wanted.add(entry.name);
    }
    const files = new Map<string, Blob>();
    for (const { fileHeader, extraction } of reader.extract({ files: (f) => wanted.has(f.name) }).files) {
      if (extraction)
        files.set(fileHeader.name.replaceAll('\\', '/'), new Blob([new Uint8Array(extraction)]));
    }
    self.postMessage({ files });
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Could not read RAR archive.' });
  }
};
