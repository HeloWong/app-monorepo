import { useCallback, useState } from 'react';

import { WebView } from 'react-native-webview';

import { Image, Stack } from '@onekeyhq/components';

import { YMVEIN_PALM_STILL_IMAGE } from './types';
import { YMVEIN_PALM_MODEL_HTML } from './ymveinPalmModelHtml.generated';

import type { IYmveinPalmModelProps } from './types';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

const WEBVIEW_SOURCE = { html: YMVEIN_PALM_MODEL_HTML };
const WEBVIEW_STYLE = { flex: 1, backgroundColor: 'transparent' } as const;

// Native: the same offline WebGL2 page runs inside a sandboxed WebView. The
// page is static, so any navigation away from it is refused.
export function YmveinPalmModel({
  light: _light,
  interactive = true,
  ...rest
}: IYmveinPalmModelProps) {
  const [failed, setFailed] = useState(false);
  const onFail = useCallback(() => setFailed(true), []);
  const onShouldStartLoad = useCallback(
    (req: ShouldStartLoadRequest) =>
      req.url === 'about:blank' || req.url.startsWith('data:'),
    [],
  );

  return (
    <Stack overflow="hidden" {...rest}>
      {failed ? (
        <Image
          source={YMVEIN_PALM_STILL_IMAGE}
          width="100%"
          height="100%"
          resizeMode="contain"
        />
      ) : (
        <WebView
          source={WEBVIEW_SOURCE}
          style={WEBVIEW_STYLE}
          containerStyle={WEBVIEW_STYLE}
          originWhitelist={['about:blank']}
          onShouldStartLoadWithRequest={onShouldStartLoad}
          javaScriptEnabled
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          androidLayerType="hardware"
          pointerEvents={interactive ? 'auto' : 'none'}
          onError={onFail}
          onRenderProcessGone={onFail}
        />
      )}
    </Stack>
  );
}
