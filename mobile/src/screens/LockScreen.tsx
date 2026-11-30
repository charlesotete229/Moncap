import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Palette } from '../theme/colors';

interface LockScreenProps {
  palette: Palette;
  biometricAvailable: boolean;
  onVerifyPin: (pin: string) => Promise<boolean>;
  onRecoverWithCode: (code: string) => Promise<boolean>;
  onBiometricUnlock: () => Promise<void>;
}

export function LockScreen({
  palette,
  biometricAvailable,
  onVerifyPin,
  onRecoverWithCode,
  onBiometricUnlock,
}: LockScreenProps) {
  const [pin, setPin] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    if (recoveryMode) {
      const ok = await onRecoverWithCode(recoveryCode);
      if (!ok) {
        setError('Code de secours invalide.');
      }
      return;
    }

    const ok = await onVerifyPin(pin);
    if (!ok) {
      setError('Code PIN incorrect.');
      setPin('');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.title, { color: palette.text }]}>
          {recoveryMode ? 'Récupération d’accès' : 'Espace verrouillé'}
        </Text>
        <Text style={[styles.subtitle, { color: palette.textMuted }]}>
          {recoveryMode
            ? 'Saisissez votre code de secours à 8 caractères pour réinitialiser le code PIN.'
            : 'Saisissez votre code PIN pour accéder à vos objectifs et tâches.'}
        </Text>

        {recoveryMode ? (
          <TextInput
            value={recoveryCode}
            onChangeText={setRecoveryCode}
            autoCapitalize="characters"
            maxLength={12}
            placeholder="Code de secours (ex: A1B2C3D4)"
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              {
                color: palette.text,
                backgroundColor: palette.surfaceAlt,
                borderColor: palette.border,
              },
            ]}
          />
        ) : (
          <TextInput
            value={pin}
            onChangeText={setPin}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={8}
            placeholder="Code PIN"
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              {
                color: palette.text,
                backgroundColor: palette.surfaceAlt,
                borderColor: palette.border,
              },
            ]}
          />
        )}

        {error ? <Text style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}

        <Pressable
          onPress={handleSubmit}
          style={[styles.button, { backgroundColor: palette.primary }]}
        >
          <Text style={[styles.buttonText, { color: palette.primaryText }]}>
            {recoveryMode ? 'Valider le code de secours' : 'Déverrouiller'}
          </Text>
        </Pressable>

        {!recoveryMode && biometricAvailable ? (
          <Pressable
            onPress={onBiometricUnlock}
            style={[styles.secondaryButton, { borderColor: palette.border }]}
          >
            <Text style={[styles.secondaryText, { color: palette.primary }]}>
              Utiliser la biométrie
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => {
            setError(null);
            setRecoveryMode((v) => !v);
          }}
          style={styles.linkRow}
        >
          <Text style={{ color: palette.textMuted, fontSize: 13 }}>
            {recoveryMode ? '← Revenir au code PIN' : 'Code PIN oublié ? Utiliser le code de secours'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24 },
  card: { borderRadius: 16, padding: 24, borderWidth: 1, gap: 12 },
  title: { fontSize: 25, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { fontSize: 14, lineHeight: 20 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    letterSpacing: 3,
    textAlign: 'center',
  },
  error: { fontSize: 13, fontWeight: '600' },
  button: { borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  buttonText: { fontSize: 15, fontWeight: '600' },
  secondaryButton: { borderRadius: 10, borderWidth: 1, paddingVertical: 11, alignItems: 'center' },
  secondaryText: { fontSize: 14, fontWeight: '600' },
  linkRow: { alignItems: 'center', paddingTop: 4 },
});
