import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';

import { skiaWebOptions } from '@/lib/skia-web';

export function SnowOverlay() {
  return <WithSkiaWeb getComponent={() => import('./snow-canvas')} opts={skiaWebOptions} />;
}
