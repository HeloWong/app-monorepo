package so.onekey.app.wallet.ymvein;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.facebook.react.BaseReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.module.model.ReactModuleInfo;
import com.facebook.react.module.model.ReactModuleInfoProvider;

import java.util.HashMap;
import java.util.Map;

public final class OneKeyYmveinAuthPackage extends BaseReactPackage {
    @Nullable
    @Override
    public NativeModule getModule(
        @NonNull String name,
        @NonNull ReactApplicationContext reactContext
    ) {
        if (OneKeyYmveinAuthModule.NAME.equals(name)) {
            return new OneKeyYmveinAuthModule(reactContext);
        }
        return null;
    }

    @Override
    public ReactModuleInfoProvider getReactModuleInfoProvider() {
        return () -> {
            Map<String, ReactModuleInfo> moduleInfos = new HashMap<>();
            moduleInfos.put(
                OneKeyYmveinAuthModule.NAME,
                new ReactModuleInfo(
                    OneKeyYmveinAuthModule.NAME,
                    OneKeyYmveinAuthModule.class.getName(),
                    false,
                    false,
                    false,
                    false
                )
            );
            return moduleInfos;
        };
    }
}
