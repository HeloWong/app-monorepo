import { execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

import { BIOLOGY_AUTH_ABORTED_ERROR } from '@onekeyhq/shared/types/password';

import { EWindowHelloEventType } from './enum';

import type { ChildProcess } from 'child_process';

function loadWindowsHelloModule() {
  return require('@onekeyfe/electron-windows-hello') as typeof import('@onekeyfe/electron-windows-hello');
}

type IYmveinCheckResult = {
  available?: boolean;
  busy?: boolean;
  deviceId?: string;
  userCount?: number;
  cameraReady?: boolean;
  modelsReady?: boolean;
  error?: string;
};

type IYmveinStreamProgress = {
  type: 'progress';
  stage: 'connecting' | 'waiting' | 'scanning';
  message?: string;
  reason?: string;
  deviceId?: string;
};

type IYmveinStreamResult = {
  type: 'result';
  success?: boolean;
  cancelled?: boolean;
  statusCode?: number;
  deviceId?: string;
  userId?: string;
  score?: number;
  threshold?: number;
  error?: string;
};

type IYmveinVerifyCallbackResult = {
  success: boolean;
  error?: string;
  userId?: string;
  deviceId?: string;
  score?: number;
};

// Strict WinUSB session mutex: GK1211 WinUSB is exclusive-handle, so check and
// identify must never overlap on the USB bus.
let ymveinIdentifyActive = false;
let activeIdentifyChild: ChildProcess | null = null;
let inflightCheckPromise: Promise<{
  result: boolean;
  diagnostic?: string;
}> | null = null;
let usbOperationQueue: Promise<void> = Promise.resolve();

function enqueueUsbOperation<T>(task: () => Promise<T>): Promise<T> {
  const run = usbOperationQueue.then(task, task);
  usbOperationQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function resolveYmveinHelperPath(): string | null {
  if (process.env.ONEKEY_YMVEIN_AUTH === 'false') {
    return null;
  }
  const candidates = [
    process.env.ONEKEY_YMVEIN_HELPER_PATH,
    process.resourcesPath
      ? path.join(process.resourcesPath, 'bin/ymvein/ymvein-auth-helper.exe')
      : null,
    path.resolve(
      __dirname,
      '../../../native-modules/ymvein-auth-helper/ymvein-auth-helper.exe',
    ),
    path.resolve(
      __dirname,
      '../../native-modules/ymvein-auth-helper/ymvein-auth-helper.exe',
    ),
    path.resolve(
      process.cwd(),
      'native-modules/ymvein-auth-helper/ymvein-auth-helper.exe',
    ),
    path.resolve(
      process.cwd(),
      'apps/desktop/native-modules/ymvein-auth-helper/ymvein-auth-helper.exe',
    ),
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function runYmveinCheck(helperPath: string): Promise<IYmveinCheckResult> {
  return new Promise((resolve, reject) => {
    execFile(
      helperPath,
      ['check'],
      { timeout: 4500, windowsHide: true, encoding: 'utf8' },
      (error, stdout, stderr) => {
        const trimmed = (stdout || '').trim();
        const lastLine = trimmed.split(/\r?\n/).pop() || '';
        if (lastLine.startsWith('{')) {
          try {
            resolve(JSON.parse(lastLine) as IYmveinCheckResult);
            return;
          } catch {
            // Fall through.
          }
        }
        if (error) {
          reject(new Error(stderr?.trim() || error.message));
          return;
        }
        reject(new Error('Invalid JSON output from ymvein-auth-helper'));
      },
    );
  });
}

function cancelActiveYmveinIdentify() {
  const child = activeIdentifyChild;
  if (!child) return;
  try {
    if (child.stdin && !child.stdin.destroyed && child.stdin.writable) {
      child.stdin.write('cancel\n');
      child.stdin.end();
    } else {
      child.kill();
    }
  } catch {
    try {
      child.kill();
    } catch {
      // Ignore already exited child.
    }
  }
}

function runYmveinIdentifyStream(
  helperPath: string,
  requestId: string,
  args: string[],
  timeoutMs: number,
): Promise<IYmveinStreamResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(helperPath, args, {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    activeIdentifyChild = child;

    let stdoutBuffer = '';
    let stderrText = '';
    let finalResult: IYmveinStreamResult | null = null;
    let settled = false;

    const killTimer = setTimeout(() => {
      cancelActiveYmveinIdentify();
      setTimeout(() => {
        if (!settled) {
          try {
            child.kill();
          } catch {
            // Ignore.
          }
        }
      }, 1500);
    }, timeoutMs);

    const handleLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line.startsWith('{')) return;
      try {
        const parsed = JSON.parse(line) as
          | IYmveinStreamProgress
          | IYmveinStreamResult;
        if (parsed.type === 'progress') {
          process.parentPort.postMessage({
            type: EWindowHelloEventType.VerificationProgress,
            requestId,
            progress: parsed,
          });
        } else if (parsed.type === 'result') {
          finalResult = parsed;
        }
      } catch {
        // Ignore malformed non-JSON lines.
      }
    };

    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdoutBuffer += chunk;
      let newlineIdx = stdoutBuffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = stdoutBuffer.slice(0, newlineIdx);
        stdoutBuffer = stdoutBuffer.slice(newlineIdx + 1);
        handleLine(line);
        newlineIdx = stdoutBuffer.indexOf('\n');
      }
    });

    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      stderrText += chunk;
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      if (activeIdentifyChild === child) activeIdentifyChild = null;
      reject(err);
    });

    child.on('close', () => {
      if (stdoutBuffer.trim()) {
        handleLine(stdoutBuffer);
      }
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      if (activeIdentifyChild === child) activeIdentifyChild = null;
      if (finalResult) {
        resolve(finalResult);
        return;
      }
      reject(
        new Error(
          stderrText.trim() || 'ymvein-auth-helper exited without result',
        ),
      );
    });
  });
}

async function checkWindowsHelloAvailability(
  callback: (result: boolean, diagnostic?: string) => void,
) {
  const ymveinHelper = resolveYmveinHelperPath();
  if (ymveinHelper) {
    // Never probe WinUSB while an active Identify session owns the device handle.
    if (ymveinIdentifyActive) {
      callback(true, 'YMVEIN identify active; skipping concurrent check');
      return;
    }
    if (!inflightCheckPromise) {
      inflightCheckPromise = enqueueUsbOperation(async () => {
        if (ymveinIdentifyActive) {
          return {
            result: true,
            diagnostic: 'YMVEIN identify active; skipping queued check',
          };
        }
        try {
          const res = await runYmveinCheck(ymveinHelper);
          if (res.available) {
            return { result: true };
          }
          return {
            result: false,
            diagnostic:
              res.error ||
              `YMVEIN unavailable (deviceId=${res.deviceId || 'none'}, userCount=${res.userCount ?? 0})`,
          };
        } catch (error) {
          return {
            result: false,
            diagnostic: error instanceof Error ? error.message : String(error),
          };
        }
      }).finally(() => {
        inflightCheckPromise = null;
      });
    }
    const checkOutcome = await inflightCheckPromise;
    callback(checkOutcome.result, checkOutcome.diagnostic);
    return;
  }

  try {
    const { Availability, checkAvailability } = loadWindowsHelloModule();
    const availability = await checkAvailability();
    callback(
      availability === Availability.Available,
      availability === Availability.Available ? undefined : availability,
    );
  } catch (error) {
    callback(false, error instanceof Error ? error.message : String(error));
  }
}

async function getYmveinDeviceInfo(): Promise<IYmveinCheckResult> {
  const ymveinHelper = resolveYmveinHelperPath();
  if (!ymveinHelper) {
    return { available: false, error: 'ymvein-auth-helper not found' };
  }
  if (ymveinIdentifyActive) {
    return { available: true, busy: true };
  }
  return enqueueUsbOperation(async () => {
    if (ymveinIdentifyActive) {
      return { available: true, busy: true };
    }
    try {
      return await runYmveinCheck(ymveinHelper);
    } catch (error) {
      return {
        available: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  });
}

async function requestVerificationAsync(
  requestId: string,
  params: { message: string; windowHandle: number[] },
  callback: (result: IYmveinVerifyCallbackResult, diagnostic?: string) => void,
) {
  const ymveinHelper = resolveYmveinHelperPath();
  if (ymveinHelper) {
    ymveinIdentifyActive = true;
    try {
      const res = await enqueueUsbOperation(async () => {
        const args = ['identify', '--timeout', '20000'];
        const expectedUserId =
          process.env.ONEKEY_YMVEIN_EXPECTED_USER_ID?.trim();
        if (expectedUserId) {
          args.push('--expected-user-id', expectedUserId);
        }
        return runYmveinIdentifyStream(ymveinHelper, requestId, args, 28_000);
      });
      if (res.success) {
        callback(
          {
            success: true,
            userId: res.userId,
            deviceId: res.deviceId,
            score: res.score,
          },
          `YMVEIN matched userId=${res.userId || ''} score=${res.score ?? 0}`,
        );
      } else if (res.cancelled) {
        callback({ success: false, error: 'user_cancel' });
      } else {
        callback(
          { success: false, error: res.error || '' },
          res.error || `YMVEIN identify failed (code=${res.statusCode ?? -1})`,
        );
      }
    } catch (error) {
      callback(
        { success: false, error: BIOLOGY_AUTH_ABORTED_ERROR },
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      ymveinIdentifyActive = false;
    }
    return;
  }

  try {
    const { VerificationResult, requestVerification } =
      loadWindowsHelloModule();
    const verification = await requestVerification({
      windowHandle: Buffer.from(params.windowHandle),
      message: params.message,
    });
    if (verification === VerificationResult.Verified) {
      callback({ success: true });
    } else {
      callback(
        {
          success: false,
          error:
            verification === VerificationResult.Canceled ? 'user_cancel' : '',
        },
        verification === VerificationResult.Canceled ? undefined : verification,
      );
    }
  } catch (error) {
    callback(
      { success: false, error: BIOLOGY_AUTH_ABORTED_ERROR },
      error instanceof Error ? error.message : String(error),
    );
  }
}

// Child process
process.parentPort.on(
  'message',
  (e: {
    data: {
      type: EWindowHelloEventType;
      params: unknown;
      requestId: string;
    };
  }) => {
    switch (e.data.type) {
      case EWindowHelloEventType.CheckAvailabilityAsync:
        void checkWindowsHelloAvailability((result, diagnostic) => {
          process.parentPort.postMessage({
            type: EWindowHelloEventType.CheckAvailabilityAsync,
            result,
            diagnostic,
          });
        });
        break;
      case EWindowHelloEventType.RequestVerificationAsync:
        void requestVerificationAsync(
          e.data.requestId,
          e.data.params as { message: string; windowHandle: number[] },
          (result, diagnostic) => {
            process.parentPort.postMessage({
              type: EWindowHelloEventType.RequestVerificationAsync,
              requestId: e.data.requestId,
              result,
              diagnostic,
            });
          },
        );
        break;
      case EWindowHelloEventType.CancelVerification:
        cancelActiveYmveinIdentify();
        break;
      case EWindowHelloEventType.GetYmveinDeviceInfo:
        void getYmveinDeviceInfo().then((info) => {
          process.parentPort.postMessage({
            type: EWindowHelloEventType.GetYmveinDeviceInfo,
            result: info,
          });
        });
        break;
      default:
        break;
    }
  },
);
