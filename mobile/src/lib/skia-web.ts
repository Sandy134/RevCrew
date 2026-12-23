import canvasKit from 'canvaskit-wasm/package.json';

/** Where browsers download Skia's WebAssembly build from. The web app is only used for development. */
export const skiaWebOptions = {
  locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/canvaskit-wasm@${canvasKit.version}/bin/full/${file}`,
};
