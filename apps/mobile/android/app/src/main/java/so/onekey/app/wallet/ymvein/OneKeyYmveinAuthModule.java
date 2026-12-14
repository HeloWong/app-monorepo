package so.onekey.app.wallet.ymvein;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.module.annotations.ReactModule;

@ReactModule(name = OneKeyYmveinAuthModule.NAME)
public final class OneKeyYmveinAuthModule extends ReactContextBaseJavaModule {
    public static final String NAME = "OneKeyYmveinAuth";

    public OneKeyYmveinAuthModule(@NonNull ReactApplicationContext reactContext) {
        super(reactContext);
        OneKeyYmveinSessionManager.getInstance().registerContext(reactContext);
    }

    @NonNull
    @Override
    public String getName() {
        return NAME;
    }

    @Override
    public void invalidate() {
        OneKeyYmveinSessionManager.getInstance().unregisterContext(getReactApplicationContext());
        super.invalidate();
    }

    @ReactMethod
    public void checkAvailability(Promise promise) {
        OneKeyYmveinSessionManager.getInstance().checkAvailability(
            getReactApplicationContext(),
            promise
        );
    }

    @ReactMethod
    public void identify(
        @Nullable String promptMessage,
        int timeoutMs,
        @Nullable String expectedUserId,
        Promise promise
    ) {
        OneKeyYmveinSessionManager.getInstance().identify(
            getReactApplicationContext(),
            promptMessage,
            timeoutMs,
            expectedUserId,
            promise
        );
    }

    @ReactMethod
    public void cancelIdentify() {
        OneKeyYmveinSessionManager.getInstance().cancelIdentify();
    }

    // Required by React Native NativeEventEmitter.
    @ReactMethod
    public void addListener(String eventName) {
        // No-op: events are pushed via RCTDeviceEventEmitter to registered contexts.
    }

    @ReactMethod
    public void removeListeners(int count) {
        // No-op.
    }
}
