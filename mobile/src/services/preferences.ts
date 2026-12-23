import AsyncStorage from "@react-native-async-storage/async-storage";

export const AUTO_CLEANUP_PREFERENCE = "convertx_pref_auto_cleanup";
export const COMPLETION_VIBRATION_PREFERENCE = "convertx_pref_notifications";

export async function isPreferenceEnabled(key: string): Promise<boolean> {
  return (await AsyncStorage.getItem(key).catch(() => null)) !== "0";
}

export function setPreferenceEnabled(key: string, enabled: boolean): Promise<void> {
  return AsyncStorage.setItem(key, enabled ? "1" : "0");
}
