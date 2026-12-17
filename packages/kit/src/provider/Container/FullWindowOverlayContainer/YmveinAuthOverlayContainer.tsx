import { useCallback, useEffect, useRef, useState } from 'react';

import { NativeEventEmitter, NativeModules } from 'react-native';

import {
  EVideoResizeMode,
  Icon,
  IconButton,
  Image,
  SizableText,
  Spinner,
  Stack,
  Video,
  XStack,
  YStack,
  useMedia,
} from '@onekeyhq/components';
import type { IVideoProgressData } from '@onekeyhq/components';
import {
  EDesktopIpcChannel,
  type IYmveinAuthStage,
  type IYmveinAuthStatePayload,
} from '@onekeyhq/shared/src/consts/desktopIpcChannels';
import platformEnv from '@onekeyhq/shared/src/platformEnv';

import {
  YMVEIN_PALM_GUIDE_VIDEO,
  YMVEIN_PALM_STILL_IMAGE,
} from '../../../components/YmveinPalm/types';

const INITIAL_STATE: IYmveinAuthStatePayload = {
  visible: false,
  stage: 'idle',
};

const ANDROID_YMVEIN_EVENT = 'OneKeyYmveinAuthState';

// The V8 guide video is a light studio scene; keep its stage light in both
// themes so the clip never shows a seam.
const GUIDE_STAGE_BG = '#eff1f5';

// Copy switches on the V8 storyboard timestamps (seconds).
const GUIDE_SEGMENTS = [
  '请张开手掌，掌心朝下对准光环',
  '缓慢下移并悬停，无需接触设备',
  '保持掌心朝下，缓慢抬起手掌',
] as const;

function getGuideSegment(t: number): 0 | 1 | 2 {
  if (t < 4.95 || t >= 10.58) return 0;
  if (t < 8.16) return 1;
  return 2;
}

type IAndroidYmveinNativeModule = {
  cancelIdentify?: () => void;
  addListener?: (eventName: string) => void;
  removeListeners?: (count: number) => void;
};

type IDesktopEventApi = {
  on?: (
    channel: string,
    cb: (payload: IYmveinAuthStatePayload) => void,
  ) => (() => void) | undefined;
};

function isActiveStage(stage: IYmveinAuthStage) {
  return stage === 'connecting' || stage === 'waiting' || stage === 'scanning';
}

function getTitle(stage: IYmveinAuthStage) {
  if (stage === 'success') return '验证成功';
  if (stage === 'error') return '未能完成验证';
  return '掌静脉验证';
}

function getStatusText(
  state: IYmveinAuthStatePayload,
  cancelling: boolean,
): string {
  if (cancelling) return '正在取消识别并释放设备…';
  switch (state.stage) {
    case 'connecting':
      return '正在连接掌静脉配件…';
    case 'waiting':
      return state.statusMessage || '等待感应';
    case 'scanning':
      return state.statusMessage || '正在识别掌静脉…';
    case 'success':
      return '身份已确认，正在返回原操作';
    case 'error':
      return state.statusMessage || '请检查配件连接，调整手掌后重试';
    default:
      return state.statusMessage || '';
  }
}

function StatusIndicator({ stage }: { stage: IYmveinAuthStage }) {
  if (stage === 'success') {
    return <Icon name="CheckRadioSolid" size="$4" color="$iconSuccess" />;
  }
  if (stage === 'error') {
    return <Icon name="ErrorSolid" size="$4" color="$iconCritical" />;
  }
  return <Spinner size="small" color="$iconSuccess" />;
}

function ResultVisual({
  stage,
}: {
  stage: Extract<IYmveinAuthStage, 'success' | 'error'>;
}) {
  const isSuccess = stage === 'success';
  return (
    <Stack flex={1} alignItems="center" justifyContent="center">
      <Stack w="62%" h="78%">
        <Image
          source={YMVEIN_PALM_STILL_IMAGE}
          width="100%"
          height="100%"
          resizeMode="contain"
        />
        <Stack
          position="absolute"
          right="12%"
          bottom="14%"
          w={40}
          h={40}
          borderRadius="$full"
          borderWidth={3}
          borderColor="#ffffff"
          bg={isSuccess ? '#168348' : '#b44232'}
          alignItems="center"
          justifyContent="center"
        >
          <Icon
            name={isSuccess ? 'CheckLargeOutline' : 'CrossedLargeOutline'}
            size="$5"
            color="$iconInverse"
          />
        </Stack>
      </Stack>
    </Stack>
  );
}

export function YmveinAuthOverlayContainer() {
  const [authState, setAuthState] =
    useState<IYmveinAuthStatePayload>(INITIAL_STATE);
  const [cancelling, setCancelling] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [guideSegment, setGuideSegment] = useState<0 | 1 | 2>(0);
  const [paused, setPaused] = useState(false);
  const { gtMd } = useMedia();
  const wasActiveRef = useRef(false);

  const isSupportedPlatform =
    platformEnv.isDesktopWin || platformEnv.isNativeAndroid;

  useEffect(() => {
    if (!isSupportedPlatform) {
      return;
    }

    const handlePayload = (payload: IYmveinAuthStatePayload) => {
      const next = payload || INITIAL_STATE;
      setAuthState(next);
      if (!next.visible || next.stage === 'idle') {
        setCancelling(false);
      }
      if (next.visible && isActiveStage(next.stage)) {
        setDismissed(false);
      }
    };

    if (platformEnv.isDesktopWin) {
      const desktopApi = (
        globalThis as unknown as { desktopApi?: IDesktopEventApi }
      ).desktopApi;

      if (!desktopApi?.on) {
        return;
      }

      const unsubscribe = desktopApi.on(
        EDesktopIpcChannel.YMVEIN_AUTH_STATE,
        handlePayload,
      );

      return () => {
        unsubscribe?.();
      };
    }

    if (platformEnv.isNativeAndroid) {
      const nativeMod = (
        NativeModules as { OneKeyYmveinAuth?: IAndroidYmveinNativeModule }
      ).OneKeyYmveinAuth;
      if (!nativeMod) {
        return;
      }
      const emitter = new NativeEventEmitter(
        nativeMod as unknown as Parameters<typeof NativeEventEmitter>[0],
      );
      const subscription = emitter.addListener(
        ANDROID_YMVEIN_EVENT,
        handlePayload,
      );
      return () => {
        subscription.remove();
      };
    }
  }, [isSupportedPlatform]);

  const active = authState.visible && isActiveStage(authState.stage);

  // A fresh verification restarts the guide from its first shot.
  useEffect(() => {
    if (active && !wasActiveRef.current) {
      setGuideSegment(0);
      setPaused(false);
    }
    wasActiveRef.current = active;
  }, [active]);

  const handleCancel = useCallback(() => {
    if (cancelling) return;
    setCancelling(true);
    if (platformEnv.isDesktopWin) {
      void (
        globalThis?.desktopApiProxy?.security as
          | { cancelTouchID?: () => Promise<void> }
          | undefined
      )?.cancelTouchID?.();
    } else if (platformEnv.isNativeAndroid) {
      const nativeMod = (
        NativeModules as { OneKeyYmveinAuth?: IAndroidYmveinNativeModule }
      ).OneKeyYmveinAuth;
      nativeMod?.cancelIdentify?.();
    }
  }, [cancelling]);

  const handleClose = useCallback(() => {
    if (active) {
      handleCancel();
    } else {
      setDismissed(true);
    }
  }, [active, handleCancel]);

  const handleProgress = useCallback((data: IVideoProgressData) => {
    // React bails out when the segment is unchanged, so per-frame progress
    // events do not re-render the overlay.
    setGuideSegment(getGuideSegment(data.currentTime));
  }, []);

  const togglePaused = useCallback(() => setPaused((v) => !v), []);

  useEffect(() => {
    if (
      !platformEnv.isDesktopWin ||
      !authState.visible ||
      typeof globalThis.addEventListener !== 'function'
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    globalThis.addEventListener('keydown', onKeyDown);
    return () => globalThis.removeEventListener('keydown', onKeyDown);
  }, [authState.visible, handleClose]);

  if (!isSupportedPlatform || !authState.visible || dismissed) {
    return null;
  }

  const { stage } = authState;
  const isSuccess = stage === 'success';
  const isError = stage === 'error';
  const scorePercent =
    typeof authState.score === 'number' && authState.score > 0
      ? `${(authState.score * 100).toFixed(1)}%`
      : null;

  let instruction: string = GUIDE_SEGMENTS[guideSegment];
  if (stage === 'connecting') {
    instruction = '请确认 YMVEIN Palm Pro 已通过 USB 连接';
  } else if (isSuccess) {
    instruction = authState.userId
      ? `已匹配用户 ${authState.userId}${
          scorePercent ? ` · 匹配度 ${scorePercent}` : ''
        }`
      : '掌静脉验证已通过';
  } else if (isError) {
    instruction = '掌静脉核验未通过，请重新尝试';
  }

  const purpose =
    authState.promptMessage || authState.title
      ? `正在验证：${authState.promptMessage || authState.title || ''}`
      : null;

  return (
    <Stack
      position="absolute"
      top={0}
      left={0}
      right={0}
      bottom={0}
      zIndex={99_999}
      alignItems="center"
      justifyContent={gtMd ? 'center' : 'flex-end'}
      bg="$bgBackdrop"
      px={gtMd ? '$5' : 0}
      style={
        platformEnv.isDesktopWin
          ? ({
              backdropFilter: 'blur(6px)',
            } as unknown as Record<string, unknown>)
          : undefined
      }
    >
      <YStack
        testID="ymvein-auth-overlay"
        w={gtMd ? 412 : '100%'}
        maxWidth="100%"
        bg="$bgApp"
        borderTopLeftRadius={28}
        borderTopRightRadius={28}
        borderBottomLeftRadius={gtMd ? 28 : 0}
        borderBottomRightRadius={gtMd ? 28 : 0}
        overflow="hidden"
        elevation={12}
        pb={gtMd ? '$7' : '$10'}
      >
        <XStack
          h={64}
          pl={22}
          pr="$3"
          alignItems="center"
          justifyContent="space-between"
        >
          <XStack alignItems="center" gap="$2">
            <Icon name="OnekeyBrand" size="$8" />
            <SizableText size="$headingLg" color="$text">
              OneKey
            </SizableText>
          </XStack>
          <IconButton
            variant="tertiary"
            icon="CrossedLargeOutline"
            disabled={cancelling}
            onPress={handleClose}
            title={active ? '取消验证' : '关闭'}
          />
        </XStack>

        <Stack
          mx="$4"
          borderRadius={18}
          overflow="hidden"
          bg={GUIDE_STAGE_BG}
          aspectRatio={5 / 4}
        >
          {isSuccess || isError ? (
            <ResultVisual stage={isSuccess ? 'success' : 'error'} />
          ) : (
            <>
              <Video
                source={YMVEIN_PALM_GUIDE_VIDEO}
                muted
                repeat
                autoPlay
                paused={paused}
                controls={false}
                playInBackground={false}
                resizeMode={EVideoResizeMode.COVER}
                w="100%"
                h="100%"
                onProgress={handleProgress}
              />
              <Stack position="absolute" right={4} bottom={4}>
                <IconButton
                  variant="tertiary"
                  bg="rgba(255,255,255,0.88)"
                  icon={paused ? 'PlaySolid' : 'PauseSolid'}
                  iconProps={{ color: '#585e67' }}
                  onPress={togglePaused}
                  title={paused ? '播放演示' : '暂停演示'}
                />
              </Stack>
              <XStack
                position="absolute"
                left={12}
                top={12}
                px="$2.5"
                py="$1"
                borderRadius="$full"
                bg="rgba(255,255,255,0.82)"
                alignItems="center"
                gap="$1.5"
              >
                <Stack
                  w={6}
                  h={6}
                  borderRadius="$full"
                  bg={stage === 'connecting' ? '#d29b1d' : '#20993b'}
                />
                <SizableText size="$bodySmMedium" color="#3c4148">
                  {authState.deviceId
                    ? `YMVEIN · ${authState.deviceId}`
                    : 'YMVEIN Palm Pro · GK1211'}
                </SizableText>
              </XStack>
            </>
          )}
        </Stack>

        <YStack alignItems="center" px="$5" pt="$5.5">
          <SizableText size="$heading2xl" color="$text" textAlign="center">
            {getTitle(stage)}
          </SizableText>
          {purpose ? (
            <SizableText
              mt="$1"
              size="$bodySmMedium"
              color="$textSubdued"
              textAlign="center"
            >
              {purpose}
            </SizableText>
          ) : null}
          <SizableText
            mt="$2"
            size="$bodyLg"
            color={isSuccess ? '$textSuccess' : '$textSubdued'}
            textAlign="center"
          >
            {instruction}
          </SizableText>
          <XStack mt="$5" alignItems="center" justifyContent="center" gap="$2">
            <StatusIndicator stage={stage} />
            <SizableText
              size="$bodyMd"
              color={isError ? '$textCritical' : '$textSubdued'}
            >
              {getStatusText(authState, cancelling)}
            </SizableText>
          </XStack>
        </YStack>
      </YStack>
    </Stack>
  );
}
