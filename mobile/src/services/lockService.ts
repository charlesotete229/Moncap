import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const KEY_PIN_HASH = 'moncap_pin_hash';
const KEY_PIN_SALT = 'moncap_pin_salt';
const KEY_RECOVERY_HASH = 'moncap_pin_recovery_hash';
const KEY_BIOMETRIC = 'moncap_biometric_enabled';

async function hashSecret(secret: string, salt: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${secret}`);
}

export async function isPinConfigured(): Promise<boolean> {
  const hash = await SecureStore.getItemAsync(KEY_PIN_HASH);
  return Boolean(hash);
}

/**
 * Configure le code PIN local et génère un code de secours (3.16).
 */
export async function configurePin(pin: string): Promise<string> {
  if (!/^\d{4,8}$/.test(pin)) {
    throw new Error('Le code PIN doit contenir entre 4 et 8 chiffres.');
  }
  const salt = Crypto.randomUUID();
  const recoveryCode = Crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
  const [pinHash, recoveryHash] = await Promise.all([
    hashSecret(pin, salt),
    hashSecret(recoveryCode, salt),
  ]);

  await Promise.all([
    SecureStore.setItemAsync(KEY_PIN_SALT, salt),
    SecureStore.setItemAsync(KEY_PIN_HASH, pinHash),
    SecureStore.setItemAsync(KEY_RECOVERY_HASH, recoveryHash),
  ]);
  return recoveryCode;
}

export async function verifyPin(pin: string): Promise<boolean> {
  const [salt, storedHash] = await Promise.all([
    SecureStore.getItemAsync(KEY_PIN_SALT),
    SecureStore.getItemAsync(KEY_PIN_HASH),
  ]);
  if (!salt || !storedHash) {
    return false;
  }
  const candidate = await hashSecret(pin, salt);
  return candidate === storedHash;
}

/**
 * Vérifie le code de secours et désactive le verrouillage PIN en cas de succès (3.16).
 */
export async function recoverWithCode(code: string): Promise<boolean> {
  const [salt, storedRecovery] = await Promise.all([
    SecureStore.getItemAsync(KEY_PIN_SALT),
    SecureStore.getItemAsync(KEY_RECOVERY_HASH),
  ]);
  if (!salt || !storedRecovery) {
    return false;
  }
  const candidate = await hashSecret(code.trim().toUpperCase(), salt);
  if (candidate !== storedRecovery) {
    return false;
  }
  await disablePin();
  return true;
}

export async function disablePin(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEY_PIN_HASH),
    SecureStore.deleteItemAsync(KEY_PIN_SALT),
    SecureStore.deleteItemAsync(KEY_RECOVERY_HASH),
    SecureStore.deleteItemAsync(KEY_BIOMETRIC),
  ]);
}

export async function isBiometricEnabled(): Promise<boolean> {
  const val = await SecureStore.getItemAsync(KEY_BIOMETRIC);
  return val === '1';
}

export async function setBiometricEnabled(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(KEY_BIOMETRIC, enabled ? '1' : '0');
}

export async function canUseBiometrics(): Promise<boolean> {
  const [hasHardware, isEnrolled] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ]);
  return hasHardware && isEnrolled;
}

export async function authenticateWithBiometrics(): Promise<boolean> {
  const available = await canUseBiometrics();
  if (!available) {
    return false;
  }
  const res = await LocalAuthentication.authenticateAsync({
    promptMessage: 'Déverrouiller Moncap',
    fallbackLabel: 'Utiliser le code PIN',
    cancelLabel: 'Annuler',
  });
  return res.success;
}
