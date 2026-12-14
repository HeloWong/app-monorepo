package so.onekey.app.wallet.ymvein;

import android.content.Context;
import android.hardware.usb.UsbDevice;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;

import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArraySet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Process-wide shared native singleton coordinating GK1211 Android USB Host
 * sessions across both main (UI) and background (bg) React Native runtimes.
 *
 * All USB I/O is serialized on a single worker thread and guarded by an
 * identifyActive mutex so background availability probes never collide with an
 * active Identify session.
 */
final class OneKeyYmveinSessionManager {
    static final String EVENT_AUTH_STATE = "OneKeyYmveinAuthState";

    private static final OneKeyYmveinSessionManager INSTANCE = new OneKeyYmveinSessionManager();

    private final Set<ReactApplicationContext> reactContexts = new CopyOnWriteArraySet<>();
    private final ExecutorService usbExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "onekey-ymvein-usb");
        t.setDaemon(true);
        return t;
    });
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private final AtomicBoolean identifyActive = new AtomicBoolean(false);
    private final AtomicBoolean cancelFlag = new AtomicBoolean(false);

    private OneKeyYmveinSessionManager() {}

    static OneKeyYmveinSessionManager getInstance() {
        return INSTANCE;
    }

    void registerContext(@NonNull ReactApplicationContext context) {
        reactContexts.add(context);
    }

    void unregisterContext(@NonNull ReactApplicationContext context) {
        reactContexts.remove(context);
    }

    void cancelIdentify() {
        cancelFlag.set(true);
    }

    void checkAvailability(@NonNull Context context, @NonNull Promise promise) {
        if (identifyActive.get()) {
            WritableMap map = Arguments.createMap();
            map.putBoolean("available", true);
            map.putBoolean("busy", true);
            promise.resolve(map);
            return;
        }

        Context appContext = context.getApplicationContext();
        usbExecutor.execute(() -> {
            if (identifyActive.get()) {
                WritableMap map = Arguments.createMap();
                map.putBoolean("available", true);
                map.putBoolean("busy", true);
                promise.resolve(map);
                return;
            }

            OneKeyYmveinUsbClient client = new OneKeyYmveinUsbClient(appContext);
            try {
                UsbDevice device = client.findDevice();
                if (device == null) {
                    WritableMap map = Arguments.createMap();
                    map.putBoolean("available", false);
                    map.putString("error", "YMVEIN GK1211 USB device not attached");
                    promise.resolve(map);
                    return;
                }

                // Do not trigger a system USB permission dialog during silent availability checks;
                // report available so the user can initiate Palm Vein auth and grant permission.
                if (!client.hasPermission(device)) {
                    WritableMap map = Arguments.createMap();
                    map.putBoolean("available", true);
                    map.putBoolean("permissionPending", true);
                    promise.resolve(map);
                    return;
                }

                String connectErr = client.connect(false);
                if (connectErr != null) {
                    WritableMap map = Arguments.createMap();
                    map.putBoolean("available", false);
                    map.putString("error", connectErr);
                    promise.resolve(map);
                    return;
                }

                StringBuilder err = new StringBuilder();
                OneKeyYmveinUsbClient.DeviceCapabilities caps = client.hello(err);
                if (caps == null) {
                    WritableMap map = Arguments.createMap();
                    map.putBoolean("available", false);
                    map.putString("error", err.toString());
                    promise.resolve(map);
                    return;
                }

                OneKeyYmveinUsbClient.DeviceStatus status = client.getStatus(err);
                if (status == null) {
                    WritableMap map = Arguments.createMap();
                    map.putBoolean("available", false);
                    map.putString("deviceId", caps.deviceId);
                    map.putString("error", err.toString());
                    promise.resolve(map);
                    return;
                }

                boolean available = status.cameraReady && status.modelsReady && status.userCount > 0;
                WritableMap map = Arguments.createMap();
                map.putBoolean("available", available);
                map.putString("deviceId", caps.deviceId);
                map.putInt("userCount", status.userCount);
                map.putBoolean("cameraReady", status.cameraReady);
                map.putBoolean("modelsReady", status.modelsReady);
                promise.resolve(map);
            } catch (Exception e) {
                WritableMap map = Arguments.createMap();
                map.putBoolean("available", false);
                map.putString("error", e.getMessage() != null ? e.getMessage() : "YMVEIN check error");
                promise.resolve(map);
            } finally {
                client.close();
            }
        });
    }

    void identify(
        @NonNull Context context,
        @Nullable String promptMessage,
        int timeoutMs,
        @Nullable String expectedUserId,
        @NonNull Promise promise
    ) {
        if (!identifyActive.compareAndSet(false, true)) {
            WritableMap busy = Arguments.createMap();
            busy.putBoolean("success", false);
            busy.putBoolean("cancelled", false);
            busy.putString("error", "YMVEIN identify already in progress");
            promise.resolve(busy);
            return;
        }

        cancelFlag.set(false);
        String resolvedPrompt = (promptMessage != null && !promptMessage.trim().isEmpty())
            ? promptMessage.trim()
            : "YMVEIN 掌静脉安全认证";
        String resolvedExpectedUser = expectedUserId != null ? expectedUserId.trim() : "";
        Context appContext = context.getApplicationContext();

        emitState(true, "connecting", "YMVEIN 掌静脉安全认证", resolvedPrompt,
            "正在连接 GK1211 掌静脉模组...", null, null, null, null);

        usbExecutor.execute(() -> {
            OneKeyYmveinUsbClient client = new OneKeyYmveinUsbClient(appContext);
            boolean success = false;
            boolean cancelled = false;
            String errorMsg = "";
            String deviceId = "";
            String matchedUserId = "";
            float score = 0f;

            try {
                String connectErr = client.connect(true);
                if (connectErr != null) {
                    errorMsg = connectErr;
                } else {
                    StringBuilder err = new StringBuilder();
                    OneKeyYmveinUsbClient.DeviceCapabilities caps = client.hello(err);
                    if (caps == null) {
                        errorMsg = err.length() > 0 ? err.toString() : "GK1211 Hello failed";
                    } else {
                        deviceId = caps.deviceId != null ? caps.deviceId : "";
                        OneKeyYmveinUsbClient.DeviceStatus status = client.getStatus(err);
                        if (status != null && (!status.cameraReady || !status.modelsReady)) {
                            errorMsg = "GK1211 模组尚未就绪（相机或算法模型未初始化）";
                        } else if (status != null && status.userCount <= 0) {
                            errorMsg = "GK1211 模组中尚未录入掌静脉用户";
                        } else {
                            final String devIdFinal = deviceId;
                            emitState(true, "waiting", "YMVEIN 掌静脉安全认证", resolvedPrompt,
                                "请将手掌置于模组上方 15–25 cm", null, devIdFinal, null, null);

                            final String[] lastReason = {""};
                            OneKeyYmveinUsbClient.IdentifyResult match = client.identify(
                                timeoutMs > 0 ? timeoutMs : 20000,
                                cancelFlag,
                                reason -> {
                                    if (!reason.equals(lastReason[0])) {
                                        lastReason[0] = reason;
                                        emitState(true, "scanning", "YMVEIN 掌静脉安全认证", resolvedPrompt,
                                            formatProgressReason(reason), reason, devIdFinal, null, null);
                                    }
                                }
                            );

                            matchedUserId = match.userId != null ? match.userId : "";
                            score = match.score;

                            if (cancelFlag.get() || match.statusCode == 7) {
                                cancelled = true;
                                errorMsg = "user_cancel";
                            } else if (match.ok && match.matched) {
                                if (!resolvedExpectedUser.isEmpty() &&
                                    !resolvedExpectedUser.equals(matchedUserId)) {
                                    errorMsg = "掌静脉用户不匹配（期望 " + resolvedExpectedUser + "，识别为 " + matchedUserId + "）";
                                } else {
                                    success = true;
                                }
                            } else {
                                errorMsg = (match.detail != null && !match.detail.isEmpty())
                                    ? match.detail
                                    : "掌静脉识别未通过";
                            }
                        }
                    }
                }
            } catch (Exception e) {
                errorMsg = e.getMessage() != null ? e.getMessage() : "YMVEIN USB exception";
            } finally {
                client.close();
            }

            final boolean finalSuccess = success;
            final boolean finalCancelled = cancelled;
            final String finalError = errorMsg;
            final String finalDeviceId = deviceId;
            final String finalUserId = matchedUserId;
            final float finalScore = score;

            Runnable resolveResult = () -> {
                emitState(false, "idle", null, null, null, null, null, null, null);
                identifyActive.set(false);
                WritableMap resultMap = Arguments.createMap();
                resultMap.putBoolean("success", finalSuccess);
                resultMap.putBoolean("cancelled", finalCancelled);
                if (!finalError.isEmpty()) {
                    resultMap.putString("error", finalError);
                }
                if (!finalDeviceId.isEmpty()) {
                    resultMap.putString("deviceId", finalDeviceId);
                }
                if (!finalUserId.isEmpty()) {
                    resultMap.putString("userId", finalUserId);
                }
                if (finalScore > 0f) {
                    resultMap.putDouble("score", finalScore);
                }
                promise.resolve(resultMap);
            };

            if (finalSuccess) {
                emitState(true, "success", "YMVEIN 掌静脉安全认证", resolvedPrompt,
                    "掌静脉认证通过", null, finalDeviceId, finalUserId, (double) finalScore);
                mainHandler.postDelayed(resolveResult, 850L);
            } else if (finalCancelled) {
                resolveResult.run();
            } else {
                emitState(true, "error", "YMVEIN 掌静脉安全认证", resolvedPrompt,
                    finalError.isEmpty() ? "掌静脉识别失败" : finalError,
                    null, finalDeviceId, null, null);
                mainHandler.postDelayed(resolveResult, 1200L);
            }
        });
    }

    private void emitState(
        boolean visible,
        @NonNull String stage,
        @Nullable String title,
        @Nullable String promptMessage,
        @Nullable String statusMessage,
        @Nullable String reason,
        @Nullable String deviceId,
        @Nullable String userId,
        @Nullable Double score
    ) {
        for (ReactApplicationContext ctx : reactContexts) {
            try {
                if (!ctx.hasActiveReactInstance()) {
                    continue;
                }
                WritableMap payload = Arguments.createMap();
                payload.putBoolean("visible", visible);
                payload.putString("stage", stage);
                if (title != null) payload.putString("title", title);
                if (promptMessage != null) payload.putString("promptMessage", promptMessage);
                if (statusMessage != null) payload.putString("statusMessage", statusMessage);
                if (reason != null) payload.putString("reason", reason);
                if (deviceId != null && !deviceId.isEmpty()) payload.putString("deviceId", deviceId);
                if (userId != null && !userId.isEmpty()) payload.putString("userId", userId);
                if (score != null && score > 0.0) payload.putDouble("score", score);

                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
                    .emit(EVENT_AUTH_STATE, payload);
            } catch (Exception ignored) {
                // Ignore context teardown races.
            }
        }
    }

    @NonNull
    private static String formatProgressReason(@NonNull String reason) {
        String lower = reason.toLowerCase(Locale.ROOT);
        if (lower.isEmpty()) {
            return "请将手掌置于模组上方 15–25 cm";
        }
        if (lower.contains("no_hand") || lower.contains("waiting")) {
            return "未检测到手掌，请将手掌置于模组上方 15–25 cm";
        }
        if (lower.contains("too_close")) {
            return "手掌过近，请稍微抬高至 15–25 cm";
        }
        if (lower.contains("too_far")) {
            return "手掌过远，请稍微靠近至 15–25 cm";
        }
        if (lower.contains("blur") || lower.contains("motion") || lower.contains("hold")) {
            return "请保持手掌平稳...";
        }
        return "正在识别掌静脉 (" + reason + ")";
    }
}
