const { withAndroidManifest, withAppBuildGradle } = require("expo/config-plugins");

/**
 * Expo config plugin enforcing 100% offline Android configuration:
 *  - Removes android.permission.INTERNET (including transitive merges via tools:node="remove")
 *  - Adds pickFirst for libc++_shared.so to resolve FFmpeg / ONNX Runtime / React Native conflicts
 */
module.exports = function withOfflineOnly(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    if (!manifest.$["xmlns:tools"]) {
      manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    }
    const permissions = manifest["uses-permission"] || [];
    const filtered = permissions.filter(
      (p) => p?.$?.["android:name"] !== "android.permission.INTERNET"
    );
    filtered.push({
      $: {
        "android:name": "android.permission.INTERNET",
        "tools:node": "remove",
      },
    });
    manifest["uses-permission"] = filtered;
    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes("libc++_shared.so")) {
      mod.modResults.contents = mod.modResults.contents.replace(
        "android {",
        'android {\n    packagingOptions {\n        jniLibs {\n            pickFirsts += ["**/libc++_shared.so"]\n        }\n    }\n'
      );
    }
    return mod;
  });

  return config;
};
