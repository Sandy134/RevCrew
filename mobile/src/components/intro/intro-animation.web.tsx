import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';

import { skiaWebOptions } from '@/lib/skia-web';

export function IntroAnimation({ onFinish }: { onFinish: () => void }) {
  return <WithSkiaWeb getComponent={() => import('./intro-scene')} opts={skiaWebOptions} componentProps={{ onFinish }} />;
}
