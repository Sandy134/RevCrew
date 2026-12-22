import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import canvasKit from 'canvaskit-wasm/package.json';

// Browsers need Skia's WebAssembly build first. The web app is only used for development.
export function IntroAnimation({ onFinish }: { onFinish: () => void }) {
  return (
    <WithSkiaWeb
      getComponent={() => import('./intro-scene')}
      opts={{ locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/canvaskit-wasm@${canvasKit.version}/bin/full/${file}` }}
      componentProps={{ onFinish }}
    />
  );
}
