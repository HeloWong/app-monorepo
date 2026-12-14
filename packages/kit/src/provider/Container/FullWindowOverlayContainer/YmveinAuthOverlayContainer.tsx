import { useCallback, useEffect, useState } from 'react';

import { NativeEventEmitter, NativeModules } from 'react-native';

import {
  Button,
  Icon,
  SizableText,
  Spinner,
  Stack,
  XStack,
  YStack,
} from '@onekeyhq/components';
import {
  EDesktopIpcChannel,
  type IYmveinAuthStage,
  type IYmveinAuthStatePayload,
} from '@onekeyhq/shared/src/consts/desktopIpcChannels';
import platformEnv from '@onekeyhq/shared/src/platformEnv';

const INITIAL_STATE: IYmveinAuthStatePayload = {
  visible: false,
  stage: 'idle',
};

const ANDROID_YMVEIN_EVENT = 'OneKeyYmveinAuthState';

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

function getStepIndex(stage: IYmveinAuthStage): number {
  switch (stage) {
    case 'connecting':
      return 0;
    case 'waiting':
    case 'scanning':
      return 1;
    case 'success':
      return 2;
    default:
      return 1;
  }
}

function getStageTheme(stage: IYmveinAuthStage) {
  if (stage === 'success') {
    return {
      badgeBg: '$bgSuccessSubtle' as const,
      dotBg: '$iconSuccess' as const,
      borderColor: '$borderSuccessSubtle' as const,
      statusTextColor: '$textSuccess' as const,
      subtitle: '身份核验已完成，正在继续执行安全操作',
    };
  }
  if (stage === 'error') {
    return {
      badgeBg: '$bgCriticalSubtle' as const,
      dotBg: '$iconCritical' as const,
      borderColor: '$borderCriticalSubtle' as const,
      statusTextColor: '$textCritical' as const,
      subtitle: '掌静脉核验未通过，请重试',
    };
  }
  const isActiveScan = stage === 'waiting' || stage === 'scanning';
  return {
    badgeBg: '$bgSubtle' as const,
    dotBg: '$iconActive' as const,
    borderColor: isActiveScan
      ? ('$borderActive' as const)
      : ('$borderSubtle' as const),
    statusTextColor: '$text' as const,
    subtitle: '请将已录入的手掌自然悬停于模组上方 15–25 cm',
  };
}

function renderStageIcon(stage: IYmveinAuthStage) {
  if (stage === 'connecting') {
    return <Spinner size="large" />;
  }
  if (stage === 'success') {
    return (
      <Icon name="ShieldCheckDoneSolid" size="$10" color="$iconSuccess" />
    );
  }
  if (stage === 'error') {
    return <Icon name="XCircleSolid" size="$10" color="$iconCritical" />;
  }
  return <Icon name="TouchIdSolid" size="$10" color="$iconActive" />;
}

function getStepColors(done: boolean, active: boolean) {
  if (done) {
    return { bg: '$iconSuccess' as const, text: '$textSuccess' as const };
  }
  if (active) {
    return { bg: '$iconActive' as const, text: '$text' as const };
  }
  return { bg: '$bgStrong' as const, text: '$textSubdued' as const };
}

export function YmveinAuthOverlayContainer() {
  const [authState, setAuthState] =
    useState<IYmveinAuthStatePayload>(INITIAL_STATE);
  const [cancelling, setCancelling] = useState(false);

  const isSupportedPlatform =
    platformEnv.isDesktopWin || platformEnv.isNativeAndroid;

  useEffect(() => {
    if (!isSupportedPlatform) {
      return;
    }

    const handlePayload = (payload: IYmveinAuthStatePayload) => {
      setAuthState(payload || INITIAL_STATE);
      if (!payload?.visible || payload.stage === 'idle') {
        setCancelling(false);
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

  useEffect(() => {
    if (
      !platformEnv.isDesktopWin ||
      !authState.visible ||
      typeof globalThis.addEventListener !== 'function'
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        (authState.stage === 'connecting' ||
          authState.stage === 'waiting' ||
          authState.stage === 'scanning')
      ) {
        handleCancel();
      }
    };
    globalThis.addEventListener('keydown', onKeyDown);
    return () => globalThis.removeEventListener('keydown', onKeyDown);
  }, [authState.stage, authState.visible, handleCancel]);

  if (!isSupportedPlatform || !authState.visible) {
    return null;
  }

  const isSuccess = authState.stage === 'success';
  const isError = authState.stage === 'error';
  const currentStep = getStepIndex(authState.stage);
  const theme = getStageTheme(authState.stage);

  const scorePercent =
    typeof authState.score === 'number' && authState.score > 0
      ? `${(authState.score * 100).toFixed(1)}%`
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
      justifyContent="center"
      bg="$bgBackdrop"
      px="$5"
      style={
        platformEnv.isDesktopWin
          ? ({
              backdropFilter: 'blur(6px)',
            } as unknown as Record<string, unknown>)
          : undefined
      }
    >
      <YStack
        w={384}
        maxWidth="100%"
        bg="$bgApp"
        borderRadius="$5"
        borderWidth={1}
        borderColor="$borderSubtle"
        p="$6"
        space="$5"
        alignItems="center"
        elevation={12}
      >
        <XStack
          bg="$bgSubtle"
          px="$3"
          py="$1.5"
          borderRadius="$full"
          alignItems="center"
          space="$2"
        >
          <Stack w={8} h={8} borderRadius="$full" bg={theme.dotBg} />
          <SizableText size="$bodySmMedium" color="$textSubdued">
            {authState.deviceId
              ? `YMVEIN · ${authState.deviceId}`
              : 'YMVEIN · GK1211 掌静脉模组'}
          </SizableText>
        </XStack>

        <Stack
          w={88}
          h={88}
          borderRadius="$full"
          bg={theme.badgeBg}
          borderWidth={2}
          borderColor={theme.borderColor}
          alignItems="center"
          justifyContent="center"
        >
          {renderStageIcon(authState.stage)}
        </Stack>

        <YStack alignItems="center" space="$1.5" w="100%">
          <SizableText size="$headingLg" color="$text" textAlign="center">
            {authState.promptMessage || authState.title || 'YMVEIN 掌静脉认证'}
          </SizableText>
          <SizableText size="$bodyMd" color="$textSubdued" textAlign="center">
            {theme.subtitle}
          </SizableText>
        </YStack>

        <YStack
          w="100%"
          bg={theme.badgeBg}
          borderRadius="$3"
          px="$4"
          py="$3"
          alignItems="center"
          space="$1"
        >
          <SizableText
            size="$bodyMdMedium"
            color={theme.statusTextColor}
            textAlign="center"
          >
            {cancelling
              ? '正在取消识别并释放设备...'
              : authState.statusMessage || '等待掌静脉识别...'}
          </SizableText>
          {isSuccess && authState.userId ? (
            <SizableText size="$bodySm" color="$textSuccess" textAlign="center">
              {`已匹配用户：${authState.userId}${scorePercent ? ` · 匹配度 ${scorePercent}` : ''}`}
            </SizableText>
          ) : null}
        </YStack>

        <XStack w="100%" justifyContent="space-between" px="$2">
          {['连接设备', '掌静脉识别', '授权通过'].map((label, idx) => {
            const done = isSuccess ? true : idx < currentStep;
            const active = !isSuccess && !isError && idx === currentStep;
            const stepColors = getStepColors(done, active);
            return (
              <XStack key={label} alignItems="center" space="$1.5">
                <Stack
                  w={18}
                  h={18}
                  borderRadius="$full"
                  bg={stepColors.bg}
                  alignItems="center"
                  justifyContent="center"
                >
                  <SizableText size="$bodySmMedium" color="$textInverse">
                    {done ? '✓' : String(idx + 1)}
                  </SizableText>
                </Stack>
                <SizableText size="$bodySm" color={stepColors.text}>
                  {label}
                </SizableText>
              </XStack>
            );
          })}
        </XStack>

        {!isSuccess && !isError ? (
          <Button
            w="100%"
            size="large"
            variant="secondary"
            disabled={cancelling}
            onPress={handleCancel}
          >
            {cancelling ? '正在取消...' : '取消验证'}
          </Button>
        ) : null}
      </YStack>
    </Stack>
  );
}
