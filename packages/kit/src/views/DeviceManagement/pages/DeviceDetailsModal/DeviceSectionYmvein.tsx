import { useCallback, useEffect, useState } from 'react';

import {
  Dialog,
  Icon,
  SizableText,
  Spinner,
  Toast,
  XStack,
  YStack,
} from '@onekeyhq/components';
import { ListItem } from '@onekeyhq/kit/src/components/ListItem';
import { YmveinPalmModel } from '@onekeyhq/kit/src/components/YmveinPalm';
import type { IYmveinPalmLight } from '@onekeyhq/kit/src/components/YmveinPalm';
import biologyAuth from '@onekeyhq/shared/src/biologyAuth';
import type { IYmveinDeviceInfo } from '@onekeyhq/shared/src/biologyAuth/types';
import {
  YMVEIN_PALM_PRO_DISPLAY_NAME,
  YMVEIN_PALM_PRO_MODEL,
} from '@onekeyhq/shared/src/config/demoMockConfig';
import platformEnv from '@onekeyhq/shared/src/platformEnv';
import { BIOLOGY_AUTH_CANCEL_ERROR } from '@onekeyhq/shared/types/password';

import { ListItemGroup } from '../ListItemGroup';
import { LIST_ITEM_TITLE_SIZE } from '../listItemGroupLayout';

type IRowTone = 'success' | 'warning' | 'critical' | 'default';

const TONE_COLOR: Record<
  IRowTone,
  '$textSuccess' | '$textCaution' | '$textCritical' | '$textSubdued'
> = {
  success: '$textSuccess',
  warning: '$textCaution',
  critical: '$textCritical',
  default: '$textSubdued',
};

function InfoRow({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: string;
  tone?: IRowTone;
}) {
  return (
    <XStack
      py="$3"
      px="$4"
      borderRadius="$3"
      bg="$bgSubdued"
      alignItems="center"
      justifyContent="space-between"
      gap="$3"
    >
      <SizableText size="$bodyMd" color="$text">
        {label}
      </SizableText>
      <SizableText
        size="$bodyMdMedium"
        color={TONE_COLOR[tone]}
        textAlign="right"
      >
        {value}
      </SizableText>
    </XStack>
  );
}

function ModelStage({
  height,
  light = 'scanning',
}: {
  height: number;
  light?: IYmveinPalmLight;
}) {
  return (
    <YStack
      h={height}
      borderRadius="$4"
      overflow="hidden"
      bg="$bgSubdued"
      alignItems="center"
      justifyContent="center"
    >
      <YmveinPalmModel w="100%" h="100%" light={light} />
    </YStack>
  );
}

function getModelHint() {
  return platformEnv.isNative
    ? '拖动旋转 · 双指缩放 · 双击复位'
    : '拖动旋转 · Ctrl + 滚轮缩放 · 双击复位';
}

export function showYmvein3DModelDialog() {
  Dialog.show({
    title: YMVEIN_PALM_PRO_DISPLAY_NAME,
    description: `掌静脉配件 · ${YMVEIN_PALM_PRO_MODEL}`,
    showFooter: false,
    renderContent: (
      <YStack gap="$3">
        <ModelStage height={300} />
        <SizableText size="$bodySm" color="$textSubdued" textAlign="center">
          {getModelHint()}
        </SizableText>
      </YStack>
    ),
  });
}

function formatUserCount(userCount: number | undefined): string {
  if (typeof userCount !== 'number') return '未知';
  return userCount > 0 ? `${userCount} 人` : '尚未录入';
}

function DeviceCheckContent() {
  const [info, setInfo] = useState<IYmveinDeviceInfo | undefined | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await biologyAuth.getYmveinDeviceInfo?.();
      if (!cancelled)
        setInfo(res ?? { available: false, error: 'not_supported' });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (info === null) {
    return (
      <YStack py="$8" alignItems="center" gap="$3">
        <Spinner size="large" />
        <SizableText size="$bodyMd" color="$textSubdued">
          正在读取配件状态…
        </SizableText>
      </YStack>
    );
  }

  const connected = Boolean(info?.available);
  const moduleReady =
    info?.cameraReady !== false && info?.modelsReady !== false;
  const userCount = info?.userCount;
  let light: IYmveinPalmLight = connected ? 'success' : 'error';
  if (info?.busy) light = 'scanning';

  return (
    <YStack gap="$2">
      <ModelStage height={180} light={light} />
      <InfoRow
        label="设备连接"
        value={connected ? '已连接 · USB' : '未连接'}
        tone={connected ? 'success' : 'critical'}
      />
      {info?.busy ? (
        <InfoRow label="当前状态" value="正在进行掌静脉识别" tone="warning" />
      ) : null}
      {info?.permissionPending ? (
        <InfoRow label="USB 权限" value="等待系统授权" tone="warning" />
      ) : null}
      {connected && !info?.busy ? (
        <>
          <InfoRow
            label="设备标识"
            value={info?.deviceId || YMVEIN_PALM_PRO_MODEL}
          />
          <InfoRow
            label="识别模组"
            value={moduleReady ? '摄像头与算法模型就绪' : '模组未就绪'}
            tone={moduleReady ? 'success' : 'critical'}
          />
          <InfoRow
            label="已录入掌静脉"
            value={formatUserCount(userCount)}
            tone={
              typeof userCount === 'number' && userCount > 0
                ? 'success'
                : 'warning'
            }
          />
        </>
      ) : null}
      {!connected && info?.error ? (
        <SizableText size="$bodySm" color="$textSubdued">
          {`请检查 USB 连接线后重试（${info.error}）`}
        </SizableText>
      ) : null}
    </YStack>
  );
}

function showDeviceCheckDialog() {
  Dialog.show({
    title: '检查配件',
    description: '确认掌静脉配件已连接并可以进行验证。',
    showFooter: false,
    renderContent: <DeviceCheckContent />,
  });
}

function showAboutDialog() {
  Dialog.show({
    title: YMVEIN_PALM_PRO_DISPLAY_NAME,
    description: `掌静脉配件 · ${YMVEIN_PALM_PRO_MODEL}`,
    showFooter: false,
    renderContent: (
      <YStack gap="$2">
        <ModelStage height={220} />
        <InfoRow label="型号" value={YMVEIN_PALM_PRO_MODEL} />
        <InfoRow label="连接方式" value="USB · VID 0525 / PID A4A4" />
        <InfoRow label="识别方式" value="非接触掌静脉 1:N" />
        <InfoRow label="通信协议" value="YMV1 · ymvein.v1" />
        <SizableText size="$bodySm" color="$textSubdued" mt="$1">
          掌静脉验证用于确认操作者身份；验证成功不等同于交易确认，交易仍需在钱包中签名。
        </SizableText>
      </YStack>
    ),
  });
}

function DeviceSectionYmvein() {
  const [verifying, setVerifying] = useState(false);

  const onTrialVerify = useCallback(async () => {
    if (verifying) return;
    setVerifying(true);
    try {
      const res = await biologyAuth.biologyAuthenticate('试用掌静脉验证');
      if (res.success) {
        Toast.success({ title: '掌静脉验证通过' });
      } else if (res.error !== BIOLOGY_AUTH_CANCEL_ERROR) {
        Toast.error({
          title: '未能完成验证',
          message: typeof res.error === 'string' ? res.error : undefined,
        });
      }
    } finally {
      setVerifying(false);
    }
  }, [verifying]);

  const titleProps = { size: LIST_ITEM_TITLE_SIZE, color: '$text' } as const;

  return (
    <ListItemGroup withSeparator title="掌静脉配件">
      <ListItem
        title="检查配件"
        subtitle="连接状态、识别模组与已录入人数"
        titleProps={titleProps}
        drillIn
        onPress={showDeviceCheckDialog}
        testID="ymvein-device-check"
      />
      <ListItem
        title="试用掌静脉验证"
        subtitle="按引导悬停手掌，体验一次完整识别"
        titleProps={titleProps}
        drillIn={!verifying}
        onPress={onTrialVerify}
        testID="ymvein-trial-verify"
      >
        {verifying ? <Spinner size="small" /> : null}
      </ListItem>
      <ListItem
        title="查看 3D 模型"
        titleProps={titleProps}
        drillIn
        onPress={showYmvein3DModelDialog}
        testID="ymvein-view-3d"
      >
        <Icon name="CubeOutline" size="$5" color="$iconSubdued" />
      </ListItem>
      <ListItem
        title="关于配件"
        titleProps={titleProps}
        drillIn
        onPress={showAboutDialog}
        testID="ymvein-about"
      />
    </ListItemGroup>
  );
}

export default DeviceSectionYmvein;
