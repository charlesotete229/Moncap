import * as SecureStore from 'expo-secure-store';

const KEY_AUTH_TOKEN = 'moncap_auth_token';
const KEY_API_URL = 'moncap_api_url';
const DEFAULT_API_URL = 'http://10.0.2.2:8000';

export async function getStoredAuthToken(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY_AUTH_TOKEN);
}

export async function saveAuthToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_AUTH_TOKEN, token);
}

export async function clearAuthToken(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_AUTH_TOKEN);
}

export async function getStoredApiUrl(): Promise<string> {
  const stored = await SecureStore.getItemAsync(KEY_API_URL);
  return stored && stored.trim() ? stored.trim() : DEFAULT_API_URL;
}

export async function saveApiUrl(url: string): Promise<string> {
  const normalized = url.trim().replace(/\/+$/, '') || DEFAULT_API_URL;
  await SecureStore.setItemAsync(KEY_API_URL, normalized);
  return normalized;
}
