package so.onekey.app.wallet.ymvein;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.os.SystemClock;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.CRC32;

/**
 * Self-contained Android USB Host client speaking the YMVEIN v1.0 protocol
 * (48-byte YMV1 wire framing + minimal ymvein.v1 protobuf messages).
 */
final class OneKeyYmveinUsbClient {
    static final int DEFAULT_VENDOR_ID = 0x0525;
    static final int DEFAULT_PRODUCT_ID = 0xA4A4;

    private static final int YMVEIN_WIRE_VERSION = 1;
    private static final int YMVEIN_WIRE_HEADER_BYTES = 48;
    private static final int YMVEIN_WIRE_CONTROL_MAX = 8192;
    private static final int YMVEIN_WIRE_JPEG_META_MAX = 1024;
    private static final int YMVEIN_WIRE_CHUNK_MAX = 16384;
    private static final int YMVEIN_WIRE_KIND_CONTROL = 1;
    private static final int YMVEIN_WIRE_KIND_JPEG = 2;
    private static final int YMVEIN_USB_RESET_SESSION = 0x5A;
    private static final int BULK_CHUNK_MAX = 16384;
    private static final String ACTION_USB_PERMISSION =
        "so.onekey.app.wallet.YMVEIN_USB_PERMISSION";

    interface ProgressListener {
        void onProgress(@NonNull String reason);
    }

    static final class DeviceCapabilities {
        String deviceId = "";
        int maxUsers = 0;
        long galleryRevision = 0L;
        String matchingProfile = "";
        int protocolMinor = 0;
    }

    static final class DeviceStatus {
        boolean cameraReady = false;
        boolean modelsReady = false;
        boolean irEnabled = false;
        boolean tofValid = false;
        int distanceMm = 0;
        long galleryRevision = 0L;
        int userCount = 0;
        long activeRequestId = 0L;
        boolean clockValid = false;
    }

    static final class IdentifyResult {
        boolean ok = false;
        int statusCode = 0;
        String detail = "";
        boolean matched = false;
        String userId = "";
        int hand = 0;
        float score = 0f;
        float runnerUpScore = 0f;
        float threshold = 0f;
        long galleryRevision = 0L;
    }

    private static final class WireHeader {
        int kind;
        long sessionId;
        long requestId;
        int sequence;
        int metaBytes;
        int dataBytes;
        long payloadCrc32;
    }

    private static final class DecodedResponse {
        int code = 0;
        String detail = "";
        boolean hasCaps = false;
        final DeviceCapabilities caps = new DeviceCapabilities();
        boolean hasStatus = false;
        final DeviceStatus status = new DeviceStatus();
        boolean hasMatch = false;
        final IdentifyResult match = new IdentifyResult();
    }

    private static final class DecodedEnvelope {
        boolean isResponse = false;
        boolean isEvent = false;
        final DecodedResponse response = new DecodedResponse();
        String progressReason = "";
    }

    private final Context appContext;
    @Nullable private UsbDeviceConnection usbConnection;
    @Nullable private UsbInterface usbInterface;
    @Nullable private UsbEndpoint inEndpoint;
    @Nullable private UsbEndpoint outEndpoint;

    private long sessionId = 0L;
    private int nextSequence = 0;
    private long nextRequestId = 1L;
    private byte[] rxBuf = new byte[0];

    OneKeyYmveinUsbClient(@NonNull Context context) {
        this.appContext = context.getApplicationContext();
    }

    @Nullable
    UsbDevice findDevice() {
        UsbManager manager = (UsbManager) appContext.getSystemService(Context.USB_SERVICE);
        if (manager == null) {
            return null;
        }
        for (UsbDevice device : manager.getDeviceList().values()) {
            if (device.getVendorId() == DEFAULT_VENDOR_ID &&
                device.getProductId() == DEFAULT_PRODUCT_ID) {
                return device;
            }
        }
        return null;
    }

    boolean hasPermission(@NonNull UsbDevice device) {
        UsbManager manager = (UsbManager) appContext.getSystemService(Context.USB_SERVICE);
        return manager != null && manager.hasPermission(device);
    }

    @Nullable
    String connect(boolean requestPermissionIfNeeded) {
        close();
        UsbManager manager = (UsbManager) appContext.getSystemService(Context.USB_SERVICE);
        if (manager == null) {
            return "Android USB Host service is unavailable";
        }
        UsbDevice device = findDevice();
        if (device == null) {
            return "YMVEIN GK1211 USB device not found (VID 0x0525 / PID 0xA4A4)";
        }
        if (!manager.hasPermission(device)) {
            if (!requestPermissionIfNeeded) {
                return "USB permission not yet granted";
            }
            if (!requestPermissionBlocking(manager, device)) {
                return "USB device permission denied";
            }
        }

        UsbInterface matchedInterface = null;
        UsbEndpoint matchedIn = null;
        UsbEndpoint matchedOut = null;

        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface iface = device.getInterface(i);
            UsbEndpoint epIn = null;
            UsbEndpoint epOut = null;
            for (int j = 0; j < iface.getEndpointCount(); j++) {
                UsbEndpoint ep = iface.getEndpoint(j);
                if (ep.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK) {
                    if (ep.getDirection() == UsbConstants.USB_DIR_IN) {
                        epIn = ep;
                    } else if (ep.getDirection() == UsbConstants.USB_DIR_OUT) {
                        epOut = ep;
                    }
                }
            }
            if (epIn != null && epOut != null) {
                matchedInterface = iface;
                matchedIn = epIn;
                matchedOut = epOut;
                break;
            }
        }

        if (matchedInterface == null || matchedIn == null || matchedOut == null) {
            return "YMVEIN USB bulk endpoints not found";
        }

        UsbDeviceConnection connection = manager.openDevice(device);
        if (connection == null) {
            return "Failed to open YMVEIN USB device";
        }

        if (!connection.claimInterface(matchedInterface, true)) {
            connection.close();
            return "Failed to claim YMVEIN USB interface";
        }

        // Explicit YMVEIN v1.0 session reset (Vendor OUT, interface recipient, request 0x5A).
        int resetRes = connection.controlTransfer(
            0x41,
            YMVEIN_USB_RESET_SESSION,
            0,
            matchedInterface.getId(),
            null,
            0,
            1000
        );
        if (resetRes < 0) {
            connection.releaseInterface(matchedInterface);
            connection.close();
            return "YMVEIN USB session reset failed (code " + resetRes + ")";
        }

        usbConnection = connection;
        usbInterface = matchedInterface;
        inEndpoint = matchedIn;
        outEndpoint = matchedOut;
        sessionId = 0L;
        nextSequence = 0;
        nextRequestId = 1L;
        rxBuf = new byte[0];
        return null;
    }

    private boolean requestPermissionBlocking(
        @NonNull UsbManager manager,
        @NonNull UsbDevice device
    ) {
        CountDownLatch latch = new CountDownLatch(1);
        AtomicBoolean granted = new AtomicBoolean(false);
        BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (ACTION_USB_PERMISSION.equals(intent.getAction())) {
                    granted.set(intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false));
                    latch.countDown();
                }
            }
        };

        IntentFilter filter = new IntentFilter(ACTION_USB_PERMISSION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            appContext.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            appContext.registerReceiver(receiver, filter);
        }

        try {
            Intent permissionIntent = new Intent(ACTION_USB_PERMISSION);
            permissionIntent.setPackage(appContext.getPackageName());
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                flags |= PendingIntent.FLAG_MUTABLE;
            }
            PendingIntent pendingIntent = PendingIntent.getBroadcast(
                appContext,
                0,
                permissionIntent,
                flags
            );
            manager.requestPermission(device, pendingIntent);
            latch.await(15, TimeUnit.SECONDS);
            return granted.get() || manager.hasPermission(device);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        } finally {
            try {
                appContext.unregisterReceiver(receiver);
            } catch (Exception ignored) {
                // Already unregistered.
            }
        }
    }

    void close() {
        UsbDeviceConnection conn = usbConnection;
        UsbInterface iface = usbInterface;
        usbConnection = null;
        usbInterface = null;
        inEndpoint = null;
        outEndpoint = null;
        sessionId = 0L;
        nextSequence = 0;
        nextRequestId = 1L;
        rxBuf = new byte[0];
        if (conn != null) {
            try {
                if (iface != null) {
                    conn.releaseInterface(iface);
                }
            } catch (Exception ignored) {
            }
            try {
                conn.close();
            } catch (Exception ignored) {
            }
        }
    }

    @Nullable
    DeviceCapabilities hello(@NonNull StringBuilder errorOut) {
        ByteArrayOutputStream helloBody = new ByteArrayOutputStream();
        pbWriteString(helloBody, 1, "ymvein-onekey-android");
        pbWriteUint32(helloBody, 2, 1);
        pbWriteUint32(helloBody, 3, 0);

        long reqId = sendControlRequest(wrapRequestEnvelope(1, helloBody.toByteArray()), 2000);
        if (reqId < 0) {
            errorOut.append("Failed to send HELLO over USB");
            return null;
        }

        WireHeader hdr = new WireHeader();
        byte[] meta = readControlPacket(hdr, 3000, null);
        if (meta == null) {
            errorOut.append("Timed out waiting for HELLO response");
            return null;
        }

        DecodedEnvelope env = parseEnvelope(meta);
        if (env == null || !env.isResponse || env.response.code != 0 || !env.response.hasCaps) {
            errorOut.append(
                env != null && !env.response.detail.isEmpty()
                    ? env.response.detail
                    : "HELLO rejected by device"
            );
            return null;
        }

        sessionId = hdr.sessionId;
        return env.response.caps;
    }

    @Nullable
    DeviceStatus getStatus(@NonNull StringBuilder errorOut) {
        long reqId = sendControlRequest(wrapRequestEnvelope(2, new byte[0]), 2000);
        if (reqId < 0) {
            errorOut.append("Failed to send GetStatus");
            return null;
        }

        WireHeader hdr = new WireHeader();
        byte[] meta = readControlPacket(hdr, 3000, null);
        if (meta == null) {
            errorOut.append("Timed out waiting for GetStatus");
            return null;
        }

        DecodedEnvelope env = parseEnvelope(meta);
        if (env == null || !env.isResponse || env.response.code != 0 || !env.response.hasStatus) {
            errorOut.append(
                env != null && !env.response.detail.isEmpty()
                    ? env.response.detail
                    : "GetStatus failed"
            );
            return null;
        }
        return env.response.status;
    }

    @NonNull
    IdentifyResult identify(
        int timeoutMs,
        @NonNull AtomicBoolean cancelFlag,
        @Nullable ProgressListener onProgress
    ) {
        IdentifyResult result = new IdentifyResult();
        int clampedTimeout = Math.max(1000, Math.min(timeoutMs, 30000));
        ByteArrayOutputStream capture = new ByteArrayOutputStream();
        pbWriteUint32(capture, 1, clampedTimeout);

        long reqId = sendControlRequest(wrapRequestEnvelope(3, capture.toByteArray()), 2000);
        if (reqId < 0) {
            result.statusCode = 14;
            result.detail = "Failed to send Identify request";
            return result;
        }

        long deadline = SystemClock.elapsedRealtime() + clampedTimeout + 3000L;
        while (true) {
            if (cancelFlag.get()) {
                ByteArrayOutputStream cancelMsg = new ByteArrayOutputStream();
                pbWriteUint64(cancelMsg, 1, reqId);
                sendControlRequest(wrapRequestEnvelope(8, cancelMsg.toByteArray()), 500);
                result.statusCode = 7;
                result.detail = "Cancelled";
                return result;
            }
            long now = SystemClock.elapsedRealtime();
            if (now >= deadline) {
                result.statusCode = 6;
                result.detail = "Identify timed out";
                return result;
            }

            WireHeader hdr = new WireHeader();
            int slice = (int) Math.min(deadline - now, 300L);
            int readStatus = readControlPacketStatus(hdr, slice, cancelFlag);
            if (readStatus < 0) {
                result.statusCode = 14;
                result.detail = "USB framing error during Identify";
                return result;
            }
            if (readStatus == 0) {
                continue;
            }
            byte[] meta = lastDecodedMeta;
            if (hdr.kind != YMVEIN_WIRE_KIND_CONTROL || meta == null) {
                continue;
            }
            DecodedEnvelope env = parseEnvelope(meta);
            if (env == null) {
                continue;
            }
            if (env.isEvent && !env.progressReason.isEmpty()) {
                if (onProgress != null) {
                    onProgress.onProgress(env.progressReason);
                }
                continue;
            }
            if (env.isResponse && hdr.requestId == reqId) {
                if (env.response.hasMatch) {
                    result = env.response.match;
                }
                result.statusCode = env.response.code;
                result.detail = env.response.detail;
                result.ok = (env.response.code == 0);
                return result;
            }
        }
    }

    @Nullable private byte[] lastDecodedMeta;

    private long sendControlRequest(@NonNull byte[] envelope, int timeoutMs) {
        UsbDeviceConnection conn = usbConnection;
        UsbEndpoint epOut = outEndpoint;
        if (conn == null || epOut == null) {
            return -1L;
        }
        if (envelope.length < 1 || envelope.length > YMVEIN_WIRE_CONTROL_MAX) {
            return -1L;
        }

        long reqId = nextRequestId++;
        int seq = nextSequence++;
        long payloadCrc = crc32(envelope, 0, envelope.length);

        byte[] wire = new byte[YMVEIN_WIRE_HEADER_BYTES + envelope.length];
        wire[0] = 'Y';
        wire[1] = 'M';
        wire[2] = 'V';
        wire[3] = '1';
        wire[4] = (byte) YMVEIN_WIRE_VERSION;
        wire[5] = (byte) YMVEIN_WIRE_KIND_CONTROL;
        writeU16Le(wire, 8, YMVEIN_WIRE_HEADER_BYTES);
        writeU64Le(wire, 12, sessionId);
        writeU64Le(wire, 20, reqId);
        writeU32Le(wire, 28, seq & 0xFFFFFFFFL);
        writeU32Le(wire, 32, envelope.length & 0xFFFFFFFFL);
        writeU32Le(wire, 36, 0L);
        writeU32Le(wire, 40, payloadCrc);
        writeU32Le(wire, 44, crc32(wire, 0, 44));
        System.arraycopy(envelope, 0, wire, YMVEIN_WIRE_HEADER_BYTES, envelope.length);

        int offset = 0;
        while (offset < wire.length) {
            int len = Math.min(BULK_CHUNK_MAX, wire.length - offset);
            byte[] chunk = (offset == 0 && len == wire.length)
                ? wire
                : sliceBytes(wire, offset, len);
            int written = conn.bulkTransfer(epOut, chunk, chunk.length, timeoutMs);
            if (written <= 0) {
                return -1L;
            }
            offset += written;
        }
        return reqId;
    }

    @Nullable
    private byte[] readControlPacket(
        @NonNull WireHeader headerOut,
        int totalTimeoutMs,
        @Nullable AtomicBoolean cancelFlag
    ) {
        int status = readControlPacketStatus(headerOut, totalTimeoutMs, cancelFlag);
        return status == 1 ? lastDecodedMeta : null;
    }

    // Returns: 1 = decoded packet, 0 = timeout/cancelled, -1 = transport/framing error.
    private int readControlPacketStatus(
        @NonNull WireHeader headerOut,
        int totalTimeoutMs,
        @Nullable AtomicBoolean cancelFlag
    ) {
        lastDecodedMeta = null;
        long deadline = SystemClock.elapsedRealtime() + totalTimeoutMs;
        while (true) {
            if (cancelFlag != null && cancelFlag.get()) {
                return 0;
            }
            if (rxBuf.length >= YMVEIN_WIRE_HEADER_BYTES) {
                if (!decodeHeader(rxBuf, headerOut)) {
                    return -1;
                }
                int bodyLen = headerOut.metaBytes + headerOut.dataBytes;
                int totalLen = YMVEIN_WIRE_HEADER_BYTES + bodyLen;
                if (rxBuf.length >= totalLen) {
                    long actualCrc = crc32(rxBuf, YMVEIN_WIRE_HEADER_BYTES, bodyLen);
                    if (actualCrc != headerOut.payloadCrc32) {
                        return -1;
                    }
                    lastDecodedMeta = sliceBytes(rxBuf, YMVEIN_WIRE_HEADER_BYTES, headerOut.metaBytes);
                    rxBuf = sliceBytes(rxBuf, totalLen, rxBuf.length - totalLen);
                    return 1;
                }
                long now = SystemClock.elapsedRealtime();
                if (now >= deadline) {
                    return 0;
                }
                int slice = (int) Math.min(deadline - now, 250L);
                int r = readIntoBuffer(totalLen - rxBuf.length, slice);
                if (r < 0) return -1;
            } else {
                long now = SystemClock.elapsedRealtime();
                if (now >= deadline) {
                    return 0;
                }
                int slice = (int) Math.min(deadline - now, 250L);
                int r = readIntoBuffer(YMVEIN_WIRE_HEADER_BYTES - rxBuf.length, slice);
                if (r < 0) return -1;
            }
        }
    }

    private int readIntoBuffer(int targetNeeded, int timeoutMs) {
        UsbDeviceConnection conn = usbConnection;
        UsbEndpoint epIn = inEndpoint;
        if (conn == null || epIn == null) {
            return -1;
        }
        int rounded = ((Math.max(targetNeeded, 1) + 511) / 512) * 512;
        int requestBytes = Math.min(rounded, BULK_CHUNK_MAX);
        byte[] tmp = new byte[requestBytes];
        int got = conn.bulkTransfer(epIn, tmp, requestBytes, Math.max(timeoutMs, 20));
        if (got > 0) {
            byte[] merged = new byte[rxBuf.length + got];
            System.arraycopy(rxBuf, 0, merged, 0, rxBuf.length);
            System.arraycopy(tmp, 0, merged, rxBuf.length, got);
            rxBuf = merged;
            return 1;
        }
        // Android bulkTransfer returns -1 both on timeout and disconnect; verify device presence.
        if (got < 0 && findDevice() == null) {
            return -1;
        }
        return 0;
    }

    private static boolean decodeHeader(@NonNull byte[] in, @NonNull WireHeader out) {
        if (in.length < YMVEIN_WIRE_HEADER_BYTES) return false;
        if (in[0] != 'Y' || in[1] != 'M' || in[2] != 'V' || in[3] != '1') return false;
        if ((in[4] & 0xFF) != YMVEIN_WIRE_VERSION) return false;
        if (readU16Le(in, 6) != 0 ||
            readU16Le(in, 8) != YMVEIN_WIRE_HEADER_BYTES ||
            readU16Le(in, 10) != 0) {
            return false;
        }
        long headerCrc = readU32Le(in, 44);
        if (headerCrc != crc32(in, 0, 44)) {
            return false;
        }
        int kind = in[5] & 0xFF;
        long metaBytes = readU32Le(in, 32);
        long dataBytes = readU32Le(in, 36);
        if (kind == YMVEIN_WIRE_KIND_CONTROL) {
            if (metaBytes < 1 || metaBytes > YMVEIN_WIRE_CONTROL_MAX || dataBytes != 0) {
                return false;
            }
        } else if (kind == YMVEIN_WIRE_KIND_JPEG) {
            if (metaBytes < 1 || metaBytes > YMVEIN_WIRE_JPEG_META_MAX ||
                dataBytes < 1 || dataBytes > YMVEIN_WIRE_CHUNK_MAX) {
                return false;
            }
        } else {
            return false;
        }

        out.kind = kind;
        out.sessionId = readU64Le(in, 12);
        out.requestId = readU64Le(in, 20);
        out.sequence = (int) readU32Le(in, 28);
        out.metaBytes = (int) metaBytes;
        out.dataBytes = (int) dataBytes;
        out.payloadCrc32 = readU32Le(in, 40);
        return true;
    }

    // ---- Minimal Protobuf v3 codec matching ymvein.v1 ----

    private static byte[] wrapRequestEnvelope(int requestField, @NonNull byte[] body) {
        ByteArrayOutputStream req = new ByteArrayOutputStream();
        pbWriteSubmessage(req, requestField, body);
        ByteArrayOutputStream env = new ByteArrayOutputStream();
        pbWriteSubmessage(env, 1, req.toByteArray());
        return env.toByteArray();
    }

    private static void pbWriteVarint(@NonNull ByteArrayOutputStream out, long value) {
        long v = value;
        while ((v & ~0x7FL) != 0L) {
            out.write((int) ((v & 0x7FL) | 0x80L));
            v >>>= 7;
        }
        out.write((int) v);
    }

    private static void pbWriteTag(@NonNull ByteArrayOutputStream out, int field, int wireType) {
        pbWriteVarint(out, (((long) field) << 3) | (wireType & 7L));
    }

    private static void pbWriteUint32(@NonNull ByteArrayOutputStream out, int field, int val) {
        if (val == 0) return;
        pbWriteTag(out, field, 0);
        pbWriteVarint(out, val & 0xFFFFFFFFL);
    }

    private static void pbWriteUint64(@NonNull ByteArrayOutputStream out, int field, long val) {
        if (val == 0L) return;
        pbWriteTag(out, field, 0);
        pbWriteVarint(out, val);
    }

    private static void pbWriteString(@NonNull ByteArrayOutputStream out, int field, @NonNull String val) {
        if (val.isEmpty()) return;
        byte[] bytes = val.getBytes(StandardCharsets.UTF_8);
        pbWriteTag(out, field, 2);
        pbWriteVarint(out, bytes.length);
        out.write(bytes, 0, bytes.length);
    }

    private static void pbWriteSubmessage(@NonNull ByteArrayOutputStream out, int field, @NonNull byte[] sub) {
        pbWriteTag(out, field, 2);
        pbWriteVarint(out, sub.length);
        out.write(sub, 0, sub.length);
    }

    private static final class PbSlice {
        final byte[] data;
        int pos;
        final int end;

        PbSlice(byte[] data, int start, int length) {
            this.data = data;
            this.pos = start;
            this.end = start + length;
        }

        boolean eof() {
            return pos >= end;
        }

        @Nullable
        Long readVarint() {
            long result = 0L;
            int shift = 0;
            while (pos < end && shift < 64) {
                int b = data[pos++] & 0xFF;
                result |= ((long) (b & 0x7F)) << shift;
                if ((b & 0x80) == 0) {
                    return result;
                }
                shift += 7;
            }
            return null;
        }

        @Nullable
        Float readFloat() {
            if (end - pos < 4) return null;
            int bits = (data[pos] & 0xFF)
                | ((data[pos + 1] & 0xFF) << 8)
                | ((data[pos + 2] & 0xFF) << 16)
                | ((data[pos + 3] & 0xFF) << 24);
            pos += 4;
            return Float.intBitsToFloat(bits);
        }

        @Nullable
        PbSlice readLengthDelimited() {
            Long lenObj = readVarint();
            if (lenObj == null) return null;
            long len = lenObj;
            if (len < 0 || len > (end - pos)) return null;
            PbSlice sub = new PbSlice(data, pos, (int) len);
            pos += (int) len;
            return sub;
        }

        @Nullable
        String readString() {
            PbSlice sub = readLengthDelimited();
            if (sub == null) return null;
            return new String(sub.data, sub.pos, sub.end - sub.pos, StandardCharsets.UTF_8);
        }

        boolean skipField(int wireType) {
            switch (wireType) {
                case 0:
                    return readVarint() != null;
                case 1:
                    if (end - pos < 8) return false;
                    pos += 8;
                    return true;
                case 2:
                    return readLengthDelimited() != null;
                case 5:
                    if (end - pos < 4) return false;
                    pos += 4;
                    return true;
                default:
                    return false;
            }
        }
    }

    private static boolean parseCapabilities(PbSlice s, DeviceCapabilities out) {
        while (!s.eof()) {
            Long tag = s.readVarint();
            if (tag == null) return false;
            int f = (int) (tag >>> 3);
            int wt = (int) (tag & 7L);
            if (f == 1 && wt == 2) {
                String v = s.readString();
                if (v == null) return false;
                out.deviceId = v;
            } else if (f == 2 && wt == 0) {
                Long v = s.readVarint();
                if (v == null) return false;
                out.maxUsers = v.intValue();
            } else if (f == 12 && wt == 0) {
                Long v = s.readVarint();
                if (v == null) return false;
                out.galleryRevision = v;
            } else if (f == 14 && wt == 2) {
                String v = s.readString();
                if (v == null) return false;
                out.matchingProfile = v;
            } else if (f == 15 && wt == 0) {
                Long v = s.readVarint();
                if (v == null) return false;
                out.protocolMinor = v.intValue();
            } else if (!s.skipField(wt)) {
                return false;
            }
        }
        return true;
    }

    private static boolean parseStatus(PbSlice s, DeviceStatus out) {
        while (!s.eof()) {
            Long tag = s.readVarint();
            if (tag == null) return false;
            int f = (int) (tag >>> 3);
            int wt = (int) (tag & 7L);
            if (wt == 0 && f >= 1 && f <= 9) {
                Long v = s.readVarint();
                if (v == null) return false;
                switch (f) {
                    case 1: out.cameraReady = v != 0L; break;
                    case 2: out.modelsReady = v != 0L; break;
                    case 3: out.irEnabled = v != 0L; break;
                    case 4: out.tofValid = v != 0L; break;
                    case 5: out.distanceMm = v.intValue(); break;
                    case 6: out.galleryRevision = v; break;
                    case 7: out.userCount = v.intValue(); break;
                    case 8: out.activeRequestId = v; break;
                    case 9: out.clockValid = v != 0L; break;
                    default: break;
                }
            } else if (!s.skipField(wt)) {
                return false;
            }
        }
        return true;
    }

    private static boolean parseMatch(PbSlice s, IdentifyResult out) {
        while (!s.eof()) {
            Long tag = s.readVarint();
            if (tag == null) return false;
            int f = (int) (tag >>> 3);
            int wt = (int) (tag & 7L);
            if (f == 1 && wt == 0) {
                Long v = s.readVarint();
                if (v == null) return false;
                out.matched = v != 0L;
            } else if (f == 2 && wt == 2) {
                String v = s.readString();
                if (v == null) return false;
                out.userId = v;
            } else if (f == 3 && wt == 0) {
                Long v = s.readVarint();
                if (v == null) return false;
                out.hand = v.intValue();
            } else if (f == 4 && wt == 5) {
                Float v = s.readFloat();
                if (v == null) return false;
                out.score = v;
            } else if (f == 5 && wt == 5) {
                Float v = s.readFloat();
                if (v == null) return false;
                out.runnerUpScore = v;
            } else if (f == 6 && wt == 5) {
                Float v = s.readFloat();
                if (v == null) return false;
                out.threshold = v;
            } else if (f == 9 && wt == 0) {
                Long v = s.readVarint();
                if (v == null) return false;
                out.galleryRevision = v;
            } else if (!s.skipField(wt)) {
                return false;
            }
        }
        return true;
    }

    private static boolean parseResponse(PbSlice s, DecodedResponse resp) {
        while (!s.eof()) {
            Long tag = s.readVarint();
            if (tag == null) return false;
            int f = (int) (tag >>> 3);
            int wt = (int) (tag & 7L);
            if (f == 1 && wt == 0) {
                Long v = s.readVarint();
                if (v == null) return false;
                resp.code = v.intValue();
            } else if (f == 2 && wt == 2) {
                String v = s.readString();
                if (v == null) return false;
                resp.detail = v;
            } else if (f == 10 && wt == 2) {
                PbSlice sub = s.readLengthDelimited();
                if (sub == null || !parseCapabilities(sub, resp.caps)) return false;
                resp.hasCaps = true;
            } else if (f == 11 && wt == 2) {
                PbSlice sub = s.readLengthDelimited();
                if (sub == null || !parseStatus(sub, resp.status)) return false;
                resp.hasStatus = true;
            } else if (f == 13 && wt == 2) {
                PbSlice sub = s.readLengthDelimited();
                if (sub == null || !parseMatch(sub, resp.match)) return false;
                resp.hasMatch = true;
            } else if (!s.skipField(wt)) {
                return false;
            }
        }
        return true;
    }

    @Nullable
    private static String parseProgressReason(PbSlice s) {
        String reason = "";
        while (!s.eof()) {
            Long tag = s.readVarint();
            if (tag == null) return null;
            int f = (int) (tag >>> 3);
            int wt = (int) (tag & 7L);
            if (f == 4 && wt == 2) {
                String v = s.readString();
                if (v == null) return null;
                reason = v;
            } else if (!s.skipField(wt)) {
                return null;
            }
        }
        return reason;
    }

    @Nullable
    private static DecodedEnvelope parseEnvelope(@NonNull byte[] buf) {
        DecodedEnvelope out = new DecodedEnvelope();
        PbSlice s = new PbSlice(buf, 0, buf.length);
        while (!s.eof()) {
            Long tag = s.readVarint();
            if (tag == null) return null;
            int f = (int) (tag >>> 3);
            int wt = (int) (tag & 7L);
            if (f == 2 && wt == 2) {
                PbSlice sub = s.readLengthDelimited();
                if (sub == null || !parseResponse(sub, out.response)) return null;
                out.isResponse = true;
            } else if (f == 3 && wt == 2) {
                PbSlice evt = s.readLengthDelimited();
                if (evt == null) return null;
                out.isEvent = true;
                while (!evt.eof()) {
                    Long etag = evt.readVarint();
                    if (etag == null) return null;
                    int ef = (int) (etag >>> 3);
                    int ewt = (int) (etag & 7L);
                    if (ef == 1 && ewt == 2) {
                        PbSlice prog = evt.readLengthDelimited();
                        if (prog == null) return null;
                        String reason = parseProgressReason(prog);
                        if (reason == null) return null;
                        out.progressReason = reason;
                    } else if (!evt.skipField(ewt)) {
                        return null;
                    }
                }
            } else if (!s.skipField(wt)) {
                return null;
            }
        }
        return out;
    }

    // ---- Low-level helpers ----

    private static long crc32(byte[] data, int offset, int length) {
        CRC32 crc = new CRC32();
        crc.update(data, offset, length);
        return crc.getValue() & 0xFFFFFFFFL;
    }

    private static byte[] sliceBytes(byte[] src, int offset, int length) {
        byte[] out = new byte[length];
        if (length > 0) {
            System.arraycopy(src, offset, out, 0, length);
        }
        return out;
    }

    private static int readU16Le(byte[] b, int o) {
        return (b[o] & 0xFF) | ((b[o + 1] & 0xFF) << 8);
    }

    private static long readU32Le(byte[] b, int o) {
        return (b[o] & 0xFFL)
            | ((b[o + 1] & 0xFFL) << 8)
            | ((b[o + 2] & 0xFFL) << 16)
            | ((b[o + 3] & 0xFFL) << 24);
    }

    private static long readU64Le(byte[] b, int o) {
        return readU32Le(b, o) | (readU32Le(b, o + 4) << 32);
    }

    private static void writeU16Le(byte[] b, int o, int v) {
        b[o] = (byte) (v & 0xFF);
        b[o + 1] = (byte) ((v >>> 8) & 0xFF);
    }

    private static void writeU32Le(byte[] b, int o, long v) {
        b[o] = (byte) (v & 0xFFL);
        b[o + 1] = (byte) ((v >>> 8) & 0xFFL);
        b[o + 2] = (byte) ((v >>> 16) & 0xFFL);
        b[o + 3] = (byte) ((v >>> 24) & 0xFFL);
    }

    private static void writeU64Le(byte[] b, int o, long v) {
        writeU32Le(b, o, v & 0xFFFFFFFFL);
        writeU32Le(b, o + 4, v >>> 32);
    }
}
