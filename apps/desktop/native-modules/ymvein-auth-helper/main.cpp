#include <windows.h>

#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <mutex>
#include <string>
#include <thread>

#include "ymvein_client.h"

namespace {

std::mutex g_stdout_mutex;

std::string JsonEscape(const std::string& s) {
  std::string out;
  out.reserve(s.size() + 8);
  for (unsigned char c : s) {
    switch (c) {
      case '"':
        out += "\\\"";
        break;
      case '\\':
        out += "\\\\";
        break;
      case '\b':
        out += "\\b";
        break;
      case '\f':
        out += "\\f";
        break;
      case '\n':
        out += "\\n";
        break;
      case '\r':
        out += "\\r";
        break;
      case '\t':
        out += "\\t";
        break;
      default:
        if (c < 0x20) {
          char buf[8];
          std::snprintf(buf, sizeof(buf), "\\u%04x", c);
          out += buf;
        } else {
          out.push_back(static_cast<char>(c));
        }
        break;
    }
  }
  return out;
}

std::string WideToUtf8(const std::wstring& wide) {
  if (wide.empty()) return {};
  const int len = WideCharToMultiByte(
      CP_UTF8, 0, wide.data(), static_cast<int>(wide.size()), nullptr, 0, nullptr, nullptr);
  if (len <= 0) return {};
  std::string out(static_cast<size_t>(len), '\0');
  WideCharToMultiByte(
      CP_UTF8, 0, wide.data(), static_cast<int>(wide.size()), out.data(), len, nullptr, nullptr);
  return out;
}

void EmitJsonLine(const std::string& json) {
  std::lock_guard<std::mutex> lock(g_stdout_mutex);
  std::fwrite(json.data(), 1, json.size(), stdout);
  std::fputc('\n', stdout);
  std::fflush(stdout);
}

void EmitProgress(const std::string& stage,
                  const std::string& message,
                  const std::string& reason = "",
                  const std::string& device_id = "") {
  std::string json = "{\"type\":\"progress\",\"stage\":\"" + JsonEscape(stage) +
                     "\",\"message\":\"" + JsonEscape(message) + "\"";
  if (!reason.empty()) {
    json += ",\"reason\":\"" + JsonEscape(reason) + "\"";
  }
  if (!device_id.empty()) {
    json += ",\"deviceId\":\"" + JsonEscape(device_id) + "\"";
  }
  json += "}";
  EmitJsonLine(json);
}

std::string FormatProgressMessageUtf8(const std::string& reason) {
  if (reason.empty()) {
    return "\xE8\xAF\xB7\xE5\xB0\x86\xE6\x89\x8B\xE6\x8E\x8C\xE7\xBD\xAE\xE4\xBA\x8E\xE6\xA8\xA1\xE7\xBB\x84\xE4\xB8\x8A\xE6\x96\xB9 15-25 cm";
  }
  if (reason.find("NO_HAND") != std::string::npos ||
      reason.find("no_hand") != std::string::npos ||
      reason.find("waiting") != std::string::npos) {
    return "\xE6\x9C\xAA\xE6\xA3\x80\xE6\xB5\x8B\xE5\x88\xB0\xE6\x89\x8B\xE6\x8E\x8C\xEF\xBC\x8C\xE8\xAF\xB7\xE5\xB0\x86\xE6\x89\x8B\xE6\x8E\x8C\xE7\xBD\xAE\xE4\xBA\x8E\xE6\xA8\xA1\xE7\xBB\x84\xE4\xB8\x8A\xE6\x96\xB9 15-25 cm";
  }
  if (reason.find("TOO_CLOSE") != std::string::npos ||
      reason.find("too_close") != std::string::npos) {
    return "\xE6\x89\x8B\xE6\x8E\x8C\xE8\xBF\x87\xE8\xBF\x91\xEF\xBC\x8C\xE8\xAF\xB7\xE7\xA8\x8D\xE5\xBE\xAE\xE6\x8A\xAC\xE9\xAB\x98\xE8\x87\xB3 15-25 cm";
  }
  if (reason.find("TOO_FAR") != std::string::npos ||
      reason.find("too_far") != std::string::npos) {
    return "\xE6\x89\x8B\xE6\x8E\x8C\xE8\xBF\x87\xE8\xBF\x9C\xEF\xBC\x8C\xE8\xAF\xB7\xE7\xA8\x8D\xE5\xBE\xAE\xE9\x9D\xA0\xE8\xBF\x91\xE8\x87\xB3 15-25 cm";
  }
  if (reason.find("BLUR") != std::string::npos ||
      reason.find("MOTION") != std::string::npos ||
      reason.find("HOLD") != std::string::npos) {
    return "\xE8\xAF\xB7\xE4\xBF\x9D\xE6\x8C\x81\xE6\x89\x8B\xE6\x8E\x8C\xE5\xB9\xB3\xE7\xA8\xB3...";
  }
  return "\xE6\xAD\xA3\xE5\x9C\xA8\xE8\xAF\x86\xE5\x88\xAB\xE6\x8E\x8C\xE9\x9D\x99\xE8\x84\x89 (" + reason + ")";
}

int RunCheckCommand() {
  ymvein::unlock::YmveinUsbClient client;
  std::string err;
  if (!client.Connect(&err)) {
    EmitJsonLine("{\"available\":false,\"error\":\"" + JsonEscape(err) + "\"}");
    return 0;
  }
  ymvein::unlock::DeviceCapabilitiesInfo caps;
  if (!client.Hello(&caps, &err)) {
    client.Close();
    EmitJsonLine("{\"available\":false,\"error\":\"" + JsonEscape(err) + "\"}");
    return 0;
  }
  ymvein::unlock::DeviceStatusInfo status;
  if (!client.GetStatus(&status, &err)) {
    client.Close();
    EmitJsonLine("{\"available\":false,\"deviceId\":\"" + JsonEscape(caps.device_id) +
                 "\",\"error\":\"" + JsonEscape(err) + "\"}");
    return 0;
  }
  client.Close();

  const bool available = status.camera_ready && status.models_ready && status.user_count > 0;
  char buf[512];
  std::snprintf(
      buf, sizeof(buf),
      "{\"available\":%s,\"deviceId\":\"%s\",\"userCount\":%u,"
      "\"cameraReady\":%s,\"modelsReady\":%s}",
      available ? "true" : "false",
      JsonEscape(caps.device_id).c_str(),
      status.user_count,
      status.camera_ready ? "true" : "false",
      status.models_ready ? "true" : "false");
  EmitJsonLine(buf);
  return 0;
}

int RunIdentifyCommand(int argc, wchar_t** argv) {
  uint32_t timeout_ms = 20000;
  std::string expected_user_id;

  for (int i = 2; i < argc; ++i) {
    const std::wstring arg = argv[i];
    if (arg == L"--timeout" && i + 1 < argc) {
      const long val = std::wcstol(argv[++i], nullptr, 10);
      if (val >= 1000 && val <= 60000) timeout_ms = static_cast<uint32_t>(val);
    } else if (arg == L"--expected-user-id" && i + 1 < argc) {
      expected_user_id = WideToUtf8(argv[++i]);
    }
  }

  std::atomic<bool> cancel_flag{false};
  std::atomic<bool> finished{false};

  // Watch stdin for a "cancel" command or parent pipe closure so Electron UI can
  // cleanly cancel an in-flight Identify and release the WinUSB handle.
  std::thread stdin_watcher([&cancel_flag, &finished]() {
    std::string line;
    while (!finished.load() && std::getline(std::cin, line)) {
      if (line.find("cancel") != std::string::npos) {
        cancel_flag.store(true);
        break;
      }
    }
    if (!finished.load()) {
      cancel_flag.store(true);
    }
  });
  stdin_watcher.detach();

  EmitProgress(
      "connecting",
      "\xE6\xAD\xA3\xE5\x9C\xA8\xE8\xBF\x9E\xE6\x8E\xA5 GK1211 \xE6\x8E\x8C\xE9\x9D\x99\xE8\x84\x89\xE6\xA8\xA1\xE7\xBB\x84...");

  ymvein::unlock::YmveinUsbClient client;
  std::string err;
  if (!client.Connect(&err)) {
    finished.store(true);
    EmitJsonLine("{\"type\":\"result\",\"success\":false,\"cancelled\":false,\"error\":\"" +
                 JsonEscape(err.empty() ? "Failed to connect GK1211 USB device" : err) + "\"}");
    return 0;
  }

  ymvein::unlock::DeviceCapabilitiesInfo caps;
  if (!client.Hello(&caps, &err)) {
    client.Close();
    finished.store(true);
    EmitJsonLine("{\"type\":\"result\",\"success\":false,\"cancelled\":false,\"error\":\"" +
                 JsonEscape(err.empty() ? "GK1211 Hello failed" : err) + "\"}");
    return 0;
  }

  ymvein::unlock::DeviceStatusInfo status;
  if (client.GetStatus(&status, &err)) {
    if (!status.camera_ready || !status.models_ready) {
      client.Close();
      finished.store(true);
      EmitJsonLine(
          "{\"type\":\"result\",\"success\":false,\"cancelled\":false,\"deviceId\":\"" +
          JsonEscape(caps.device_id) +
          "\",\"error\":\"GK1211 device is not ready (camera or models not ready)\"}");
      return 0;
    }
    if (status.user_count == 0) {
      client.Close();
      finished.store(true);
      EmitJsonLine(
          "{\"type\":\"result\",\"success\":false,\"cancelled\":false,\"deviceId\":\"" +
          JsonEscape(caps.device_id) +
          "\",\"error\":\"No palm vein user enrolled on GK1211 device\"}");
      return 0;
    }
  }

  EmitProgress(
      "waiting",
      "\xE8\xAF\xB7\xE5\xB0\x86\xE6\x89\x8B\xE6\x8E\x8C\xE7\xBD\xAE\xE4\xBA\x8E\xE6\xA8\xA1\xE7\xBB\x84\xE4\xB8\x8A\xE6\x96\xB9 15-25 cm",
      "",
      caps.device_id);

  std::string last_reason;
  const auto match = client.Identify(
      timeout_ms, cancel_flag, [&last_reason, &caps](const std::string& reason) {
        if (reason != last_reason) {
          last_reason = reason;
          EmitProgress("scanning", FormatProgressMessageUtf8(reason), reason, caps.device_id);
        }
      });
  client.Close();
  finished.store(true);

  bool success = false;
  bool cancelled = false;
  std::string out_error;

  if (cancel_flag.load() || match.status_code == 7) {
    cancelled = true;
    out_error = "user_cancel";
  } else if (match.ok && match.matched) {
    if (!expected_user_id.empty() && match.user_id != expected_user_id) {
      out_error = "Palm vein user mismatch (expected " + expected_user_id +
                  ", matched " + match.user_id + ")";
    } else {
      success = true;
    }
  } else {
    out_error = match.detail.empty() ? "Palm vein identification failed" : match.detail;
  }

  char result_buf[1024];
  std::snprintf(
      result_buf, sizeof(result_buf),
      "{\"type\":\"result\",\"success\":%s,\"cancelled\":%s,\"statusCode\":%d,"
      "\"deviceId\":\"%s\",\"userId\":\"%s\",\"hand\":%u,"
      "\"score\":%.4f,\"threshold\":%.4f,\"error\":\"%s\"}",
      success ? "true" : "false",
      cancelled ? "true" : "false",
      match.status_code,
      JsonEscape(caps.device_id).c_str(),
      JsonEscape(match.user_id).c_str(),
      match.hand,
      match.score,
      match.threshold,
      JsonEscape(out_error).c_str());
  EmitJsonLine(result_buf);
  return 0;
}

}  // namespace

int wmain(int argc, wchar_t** argv) {
  SetConsoleOutputCP(CP_UTF8);
  if (argc < 2) {
    EmitJsonLine("{\"error\":\"Usage: ymvein-auth-helper.exe <check|identify>\"}");
    return 1;
  }
  const std::wstring cmd = argv[1];
  if (cmd == L"check") {
    return RunCheckCommand();
  }
  if (cmd == L"identify") {
    return RunIdentifyCommand(argc, argv);
  }
  EmitJsonLine("{\"error\":\"Unknown command\"}");
  return 1;
}
