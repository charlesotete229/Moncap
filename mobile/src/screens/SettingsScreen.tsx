import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { DisponibiliteHabituelle, Preference, Utilisateur } from '../domain/types';
import type { PreferencePatch } from '../repositories/userRepository';
import type { Palette } from '../theme/colors';

const JOURS_SEMAINE = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

interface SettingsScreenProps {
  palette: Palette;
  user: Utilisateur;
  preference: Preference;
  disponibilites: DisponibiliteHabituelle[];
  pendingSyncCount: number;
  conflictCount: number;
  lastSyncAt: string | null;
  apiBaseUrl: string;
  isConnected: boolean;
  isSyncing: boolean;
  pinConfigured: boolean;
  biometricAvailable: boolean;
  biometricEnabled: boolean;
  onUpdateProfile: (nom: string, prenom: string) => Promise<void>;
  onUpdatePreferences: (patch: PreferencePatch) => Promise<void>;
  onAddDisponibilite: (input: {
    jour_semaine: number;
    heure_debut: string;
    heure_fin: string;
  }) => Promise<void>;
  onDeleteDisponibilite: (id: string) => Promise<void>;
  onSaveApiUrl: (url: string) => Promise<void>;
  onRegisterRemote: (input: {
    email: string;
    password: string;
    nom: string;
    prenom: string;
  }) => Promise<void>;
  onLoginRemote: (input: { email: string; password: string }) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onLogoutRemote: () => Promise<void>;
  onConfigurePin: (pin: string) => Promise<string>;
  onDisablePin: () => Promise<void>;
  onToggleBiometric: (enabled: boolean) => Promise<void>;
}

type SectionKey = 'profile' | 'backup' | 'notifications' | 'appearance' | 'security' | 'availability' | 'help';

export function SettingsScreen(props: SettingsScreenProps) {
  const {
    palette, user, preference, disponibilites, pendingSyncCount, conflictCount,
    lastSyncAt, apiBaseUrl, isConnected, isSyncing, pinConfigured,
    biometricAvailable, biometricEnabled, onUpdateProfile, onUpdatePreferences,
    onAddDisponibilite, onDeleteDisponibilite, onSaveApiUrl, onRegisterRemote,
    onLoginRemote, onSyncNow, onLogoutRemote, onConfigurePin, onDisablePin,
    onToggleBiometric,
  } = props;

  const [openSection, setOpenSection] = useState<SectionKey | null>('profile');
  const [prenom, setPrenom] = useState(user.prenom);
  const [nom, setNom] = useState(user.nom);
  const [heureBilan, setHeureBilan] = useState(preference.heure_bilan);
  const [newPin, setNewPin] = useState('');
  const [lastRecoveryCode, setLastRecoveryCode] = useState<string | null>(null);
  const [dispoJour, setDispoJour] = useState(1);
  const [dispoDebut, setDispoDebut] = useState('18:00');
  const [dispoFin, setDispoFin] = useState('20:00');
  const [showFaq, setShowFaq] = useState(false);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrl, setServerUrl] = useState(apiBaseUrl);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(user.email ?? '');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const runSafely = async (label: string, action: () => Promise<void>) => {
    try {
      setSaving(true);
      await action();
    } catch (err) {
      Alert.alert(label, err instanceof Error ? err.message : 'Une erreur est survenue.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePin = async () => {
    if (!/^\d{4,8}$/.test(newPin)) {
      Alert.alert('Code de verrouillage', 'Choisis un code composé de 4 à 8 chiffres.');
      return;
    }
    try {
      const recovery = await onConfigurePin(newPin);
      setNewPin('');
      setLastRecoveryCode(recovery);
      Alert.alert('Verrouillage activé', `Ton code de secours est : ${recovery}\nConserve-le dans un endroit sûr.`);
    } catch (err) {
      Alert.alert('Verrouillage', err instanceof Error ? err.message : 'Une erreur est survenue.');
    }
  };

  const handleRemoteAuth = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Compte Moncap', 'Saisis ton adresse e-mail et ton mot de passe.');
      return;
    }
    await runSafely('Compte Moncap', async () => {
      if (authMode === 'register') {
        await onRegisterRemote({ email: email.trim(), password, nom, prenom });
      } else {
        await onLoginRemote({ email: email.trim(), password });
      }
      setPassword('');
    });
  };




  const fieldStyle = [styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.background }];
  const primaryButton = [styles.primaryButton, { backgroundColor: palette.primary }];
  const secondaryButton = [styles.secondaryButton, { backgroundColor: palette.surfaceAlt }];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.pageHeader}>
        <Text style={[styles.pageTitle, { color: palette.text }]}>Paramètres</Text>
        <Text style={[styles.pageIntro, { color: palette.textMuted }]}>
          Personnalise Moncap et gère tes préférences.
        </Text>
      </View>

      <SettingsSection palette={palette} sectionKey="profile" openSection={openSection} setOpenSection={setOpenSection} title="Mon profil" subtitle="Les informations affichées dans ton espace Moncap.">
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>Prénom</Text>
          <TextInput value={prenom} onChangeText={setPrenom} placeholder="Prénom" placeholderTextColor={palette.textMuted} style={fieldStyle} />
        </View>
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>Nom</Text>
          <TextInput value={nom} onChangeText={setNom} placeholder="Nom" placeholderTextColor={palette.textMuted} style={fieldStyle} />
        </View>
        <Pressable disabled={saving} onPress={() => runSafely('Profil', () => onUpdateProfile(nom.trim(), prenom.trim()))} style={primaryButton}>
          <Text style={styles.primaryButtonText}>{saving ? 'Enregistrement…' : 'Enregistrer mes informations'}</Text>
        </Pressable>
      </SettingsSection>

      <SettingsSection palette={palette} sectionKey="backup" openSection={openSection} setOpenSection={setOpenSection} title="Compte et sauvegarde" subtitle="Facultatif : sauvegarde tes données en ligne et retrouve-les sur un autre appareil.">
        <View style={[styles.infoBox, { backgroundColor: palette.surfaceAlt }]}>
          <Text style={[styles.infoText, { color: palette.text }]}>
            Tu peux utiliser Moncap sans créer de compte. Tes objectifs et tes tâches restent enregistrés sur ce téléphone. Le compte Moncap sert à synchroniser tes données avec ton serveur.
          </Text>
        </View>
        <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>État de la sauvegarde</Text>
        {isConnected ? (
          <>
            <Text style={{ color: palette.success, fontWeight: '700' }}>Compte connecté</Text>
            <Text style={[styles.helper, { color: palette.textMuted }]}>Connecté avec : {user.email ?? 'ton compte Moncap'}</Text>
            <Text style={[styles.helper, { color: palette.textMuted }]}>Dernière synchronisation : {lastSyncAt ? lastSyncAt.slice(0, 16).replace('T', ' à ') : 'Pas encore effectuée'}</Text>
            <Text style={[styles.helper, { color: palette.textMuted }]}>Éléments en attente : {pendingSyncCount} · Conflits : {conflictCount}</Text>
            <Pressable disabled={isSyncing} onPress={() => runSafely('Synchronisation', onSyncNow)} style={[primaryButton, { backgroundColor: palette.success }]}>
              <Text style={styles.primaryButtonText}>{isSyncing ? 'Synchronisation…' : 'Synchroniser maintenant'}</Text>
            </Pressable>
            <Pressable onPress={() => runSafely('Déconnexion', onLogoutRemote)} style={[styles.outlineButton, { borderColor: palette.danger }]}>
              <Text style={{ color: palette.danger, fontWeight: '700' }}>Déconnecter ce compte</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.segmentRow}>
              <Pressable onPress={() => setAuthMode('login')} style={[styles.segment, { backgroundColor: authMode === 'login' ? palette.primary : palette.surfaceAlt }]}>
                <Text style={{ color: authMode === 'login' ? palette.primaryText : palette.text, fontWeight: '700' }}>Connexion</Text>
              </Pressable>
              <Pressable onPress={() => setAuthMode('register')} style={[styles.segment, { backgroundColor: authMode === 'register' ? palette.primary : palette.surfaceAlt }]}>
                <Text style={{ color: authMode === 'register' ? palette.primaryText : palette.text, fontWeight: '700' }}>Créer un compte</Text>
              </Pressable>
            </View>
            <TextInput value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="Adresse e-mail" placeholderTextColor={palette.textMuted} style={fieldStyle} />
            <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Mot de passe" placeholderTextColor={palette.textMuted} style={fieldStyle} />
            <Pressable disabled={saving} onPress={handleRemoteAuth} style={primaryButton}>
              <Text style={styles.primaryButtonText}>{saving ? 'Patiente…' : authMode === 'register' ? 'Créer mon compte et sauvegarder' : 'Me connecter et synchroniser'}</Text>
            </Pressable>
          </>
        )}
        <Pressable onPress={() => setShowServerConfig((v) => !v)} style={styles.textAction}>
          <Text style={{ color: palette.primary, fontWeight: '600' }}>{showServerConfig ? 'Masquer les réglages avancés' : 'Réglages avancés du serveur'}</Text>
        </Pressable>
        {showServerConfig ? (
          <>
            <Text style={[styles.helper, { color: palette.textMuted }]}>À modifier uniquement si l’adresse de ton serveur FastAPI change.</Text>
            <View style={styles.inlineRow}>
              <TextInput value={serverUrl} onChangeText={setServerUrl} autoCapitalize="none" autoCorrect={false} placeholder="Adresse du serveur" placeholderTextColor={palette.textMuted} style={[fieldStyle, { flex: 1 }]} />
              <Pressable onPress={() => runSafely('Serveur', async () => { await onSaveApiUrl(serverUrl); })} style={secondaryButton}>
                <Text style={{ color: palette.text, fontWeight: '700' }}>Enregistrer</Text>
              </Pressable>
            </View>
          </>
        ) : null}
      </SettingsSection>

      <SettingsSection palette={palette} sectionKey="notifications" openSection={openSection} setOpenSection={setOpenSection} title="Notifications" subtitle="Choisis les rappels que Moncap peut t’envoyer.">
        <SettingSwitch palette={palette} title="Rappels des tâches" description="Te rappeler les tâches prévues." value={preference.notif_taches_actives === 1} onValueChange={(v) => runSafely('Notifications', () => onUpdatePreferences({ notif_taches_actives: v ? 1 : 0 }))} />
        <SettingSwitch palette={palette} title="Rappel du bilan quotidien" description="Te rappeler de faire le point sur ta journée." value={preference.notif_bilan_active === 1} onValueChange={(v) => runSafely('Notifications', () => onUpdatePreferences({ notif_bilan_active: v ? 1 : 0 }))} />
        <SettingSwitch palette={palette} title="Alertes de retard" description="Signaler les tâches qui ont dépassé leur date." value={preference.notif_alertes_actives === 1} onValueChange={(v) => runSafely('Notifications', () => onUpdatePreferences({ notif_alertes_actives: v ? 1 : 0 }))} />
        <SettingSwitch palette={palette} title="Masquer le contenu des notifications" description="Afficher une notification discrète sans le titre de tes tâches." value={preference.masquer_contenu_notif === 1} onValueChange={(v) => runSafely('Notifications', () => onUpdatePreferences({ masquer_contenu_notif: v ? 1 : 0 }))} />
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>Heure du rappel de bilan</Text>
          <View style={styles.inlineRow}>
            <TextInput value={heureBilan} onChangeText={setHeureBilan} placeholder="20:00" placeholderTextColor={palette.textMuted} style={[fieldStyle, { flex: 1 }]} />
            <Pressable onPress={() => runSafely('Heure du bilan', () => onUpdatePreferences({ heure_bilan: heureBilan.trim() || '20:00' }))} style={secondaryButton}>
              <Text style={{ color: palette.text, fontWeight: '700' }}>Enregistrer</Text>
            </Pressable>
          </View>
        </View>
      </SettingsSection>

      <SettingsSection palette={palette} sectionKey="appearance" openSection={openSection} setOpenSection={setOpenSection} title="Apparence et assistant" subtitle="Choisis le thème et active ou désactive les fonctions IA.">
        <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>Thème de l’application</Text>
        <View style={styles.segmentRow}>
          {(['auto', 'clair', 'sombre'] as const).map((theme) => (
            <Pressable key={theme} onPress={() => runSafely('Apparence', () => onUpdatePreferences({ theme }))} style={[styles.segment, { backgroundColor: preference.theme === theme ? palette.primary : palette.surfaceAlt }]}>
              <Text style={{ color: preference.theme === theme ? palette.primaryText : palette.text, fontWeight: '700' }}>{theme === 'auto' ? 'Automatique' : theme === 'clair' ? 'Clair' : 'Sombre'}</Text>
            </Pressable>
          ))}
        </View>
        <SettingSwitch palette={palette} title="Assistant intelligent" description="Autoriser les propositions et conseils générés par l’IA. L’assistant en ligne nécessite un compte Moncap connecté." value={preference.ia_active === 1} onValueChange={(v) => runSafely('Assistant', () => onUpdatePreferences({ ia_active: v ? 1 : 0 }))} />
      </SettingsSection>

      <SettingsSection palette={palette} sectionKey="security" openSection={openSection} setOpenSection={setOpenSection} title="Confidentialité et verrouillage" subtitle="Protège l’accès à Moncap sur cet appareil.">
        <View style={[styles.infoBox, { backgroundColor: palette.surfaceAlt }]}>
          <Text style={[styles.infoText, { color: palette.text }]}>Le code de verrouillage est enregistré sur ce téléphone. Moncap peut le demander lorsque tu ouvres à nouveau l’application.</Text>
        </View>
        <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>État : {pinConfigured ? 'Verrouillage activé' : 'Aucun code configuré'}</Text>
        {!pinConfigured ? (
          <>
            <TextInput value={newPin} onChangeText={setNewPin} keyboardType="number-pad" secureTextEntry maxLength={8} placeholder="Choisir un code de 4 à 8 chiffres" placeholderTextColor={palette.textMuted} style={fieldStyle} />
            <Pressable onPress={handleSavePin} style={primaryButton}>
              <Text style={styles.primaryButtonText}>Activer le verrouillage</Text>
            </Pressable>
          </>
        ) : (
          <>
            {biometricAvailable ? (
              <SettingSwitch palette={palette} title="Déverrouillage biométrique" description="Utiliser l’empreinte ou la reconnaissance biométrique disponible sur ton appareil." value={biometricEnabled} onValueChange={(v) => runSafely('Biométrie', () => onToggleBiometric(v))} />
            ) : null}
            <Pressable onPress={() => Alert.alert('Désactiver le verrouillage', 'Veux-tu vraiment retirer le code de verrouillage ?', [{ text: 'Annuler', style: 'cancel' }, { text: 'Désactiver', style: 'destructive', onPress: () => runSafely('Verrouillage', onDisablePin) }])} style={[styles.outlineButton, { borderColor: palette.danger }]}>
              <Text style={{ color: palette.danger, fontWeight: '700' }}>Désactiver le verrouillage</Text>
            </Pressable>
          </>
        )}
        {lastRecoveryCode ? <Text style={{ color: palette.warning, fontWeight: '700', fontSize: 12 }}>Code de secours : {lastRecoveryCode} · Garde-le en lieu sûr.</Text> : null}
      </SettingsSection>

      <SettingsSection palette={palette} sectionKey="availability" openSection={openSection} setOpenSection={setOpenSection} title="Mes horaires disponibles" subtitle="Indique les moments où tu es généralement libre pour aider Moncap à proposer un planning réaliste.">
        <View style={styles.segmentRow}>
          {JOURS_SEMAINE.map((day, index) => (
            <Pressable key={day} onPress={() => setDispoJour(index + 1)} style={[styles.dayChip, { backgroundColor: dispoJour === index + 1 ? palette.primary : palette.surfaceAlt }]}>
              <Text style={{ color: dispoJour === index + 1 ? palette.primaryText : palette.text, fontWeight: '700', fontSize: 11 }}>{day.slice(0, 3)}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.inlineRow}>
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>De</Text>
            <TextInput value={dispoDebut} onChangeText={setDispoDebut} placeholder="18:00" placeholderTextColor={palette.textMuted} style={fieldStyle} />
          </View>
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>À</Text>
            <TextInput value={dispoFin} onChangeText={setDispoFin} placeholder="20:00" placeholderTextColor={palette.textMuted} style={fieldStyle} />
          </View>
        </View>
        <Pressable onPress={() => runSafely('Horaires disponibles', () => onAddDisponibilite({ jour_semaine: dispoJour, heure_debut: dispoDebut.trim(), heure_fin: dispoFin.trim() }))} style={primaryButton}>
          <Text style={styles.primaryButtonText}>Ajouter cet horaire</Text>
        </Pressable>
        {disponibilites.length === 0 ? <Text style={[styles.helper, { color: palette.textMuted }]}>Aucun horaire enregistré pour le moment.</Text> : disponibilites.map((item) => (
          <View key={item.id_disponibilite} style={styles.availabilityRow}>
            <Text style={{ color: palette.text, flex: 1 }}>{JOURS_SEMAINE[item.jour_semaine - 1] ?? `Jour ${item.jour_semaine}`} · {item.heure_debut} – {item.heure_fin}</Text>
            <Pressable onPress={() => runSafely('Horaires disponibles', () => onDeleteDisponibilite(item.id_disponibilite))}>
              <Text style={{ color: palette.danger, fontWeight: '700' }}>Supprimer</Text>
            </Pressable>
          </View>
        ))}
      </SettingsSection>

      <SettingsSection palette={palette} sectionKey="help" openSection={openSection} setOpenSection={setOpenSection} title="Aide et questions fréquentes" subtitle="Retrouve les explications sur les principales fonctions de Moncap.">
        <Pressable onPress={() => setShowFaq((v) => !v)} style={styles.textAction}>
          <Text style={{ color: palette.primary, fontWeight: '700' }}>{showFaq ? 'Masquer les réponses' : 'Afficher les questions fréquentes'}</Text>
        </Pressable>
        {showFaq ? (
          <View style={{ gap: 12 }}>
            <FaqItem palette={palette} question="Puis-je utiliser Moncap sans compte ?" answer="Oui. Les objectifs, les tâches et les bilans sont enregistrés sur ton téléphone. Le compte sert à synchroniser les données en ligne." />
            <FaqItem palette={palette} question="À quoi sert la synchronisation ?" answer="Elle permet de sauvegarder les données sur ton serveur et de les retrouver sur un autre appareil connecté au même compte." />
            <FaqItem palette={palette} question="À quoi servent les horaires disponibles ?" answer="Ils indiquent à l’assistant les créneaux où tu peux travailler afin qu’il propose un planning adapté." />
            <FaqItem palette={palette} question="Comment protéger l’application ?" answer="Active le code de verrouillage dans Confidentialité et verrouillage. Si ton appareil le permet, tu peux aussi utiliser la biométrie." />
          </View>
        ) : null}
        <Text style={[styles.helper, { color: palette.textMuted }]}>Moncap · Version 1.0.0</Text>
      </SettingsSection>
    </ScrollView>
  );
}

function SettingsSection({
  palette, sectionKey, openSection, setOpenSection, title, subtitle, children,
}: {
  palette: Palette;
  sectionKey: SectionKey;
  openSection: SectionKey | null;
  setOpenSection: React.Dispatch<React.SetStateAction<SectionKey | null>>;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const expanded = openSection === sectionKey;
  return (
    <View style={[styles.sectionCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setOpenSection((current) => current === sectionKey ? null : sectionKey)}
        style={styles.sectionHeader}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>{title}</Text>
          <Text style={[styles.sectionSubtitle, { color: palette.textMuted }]}>{subtitle}</Text>
        </View>
        <Text style={{ color: palette.primary, fontSize: 20, fontWeight: '700' }}>{expanded ? '−' : '+'}</Text>
      </Pressable>
      {expanded ? <View style={[styles.sectionBody, { borderTopColor: palette.border }]}>{children}</View> : null}
    </View>
  );
}

function SettingSwitch({
  palette, title, description, value, onValueChange,
}: {
  palette: Palette; title: string; description: string; value: boolean; onValueChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1, gap: 3, paddingRight: 12 }}>
        <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14 }}>{title}</Text>
        <Text style={{ color: palette.textMuted, fontSize: 12, lineHeight: 17 }}>{description}</Text>
      </View>
      <Switch value={value} onValueChange={onValueChange} trackColor={{ false: palette.border, true: palette.primary }} />
    </View>
  );
}

function FaqItem({ palette, question, answer }: { palette: Palette; question: string; answer: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: palette.text, fontWeight: '700', fontSize: 13 }}>{question}</Text>
      <Text style={{ color: palette.textMuted, fontSize: 12, lineHeight: 18 }}>{answer}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 36, gap: 12 },
  pageHeader: { gap: 5, paddingBottom: 4 },
  pageTitle: { fontSize: 27, fontWeight: '800', letterSpacing: -0.5 },
  pageIntro: { fontSize: 13, lineHeight: 19 },
  sectionCard: { borderRadius: 17, borderWidth: 1, overflow: 'hidden' },
  sectionHeader: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  sectionTitle: { fontSize: 15, fontWeight: '800' },
  sectionSubtitle: { fontSize: 12, lineHeight: 17 },
  sectionBody: { borderTopWidth: 1, padding: 16, gap: 14 },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '700' },
  helper: { fontSize: 12, lineHeight: 18 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 12, fontSize: 14, minHeight: 46 },
  primaryButton: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 12 },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13, textAlign: 'center' },
  secondaryButton: { minHeight: 44, borderRadius: 11, paddingHorizontal: 14, justifyContent: 'center', alignItems: 'center' },
  outlineButton: { minHeight: 44, borderWidth: 1, borderRadius: 11, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14 },
  segmentRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  segment: { flexGrow: 1, minHeight: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 9 },
  inlineRow: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  infoBox: { borderRadius: 12, padding: 12 },
  infoText: { fontSize: 12, lineHeight: 18 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dayChip: { width: 42, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  availabilityRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#E5E7EB', paddingTop: 8, gap: 10 },
  textAction: { paddingVertical: 3 },
});
