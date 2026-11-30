import { StatusBar } from 'expo-status-bar';
import * as SQLite from 'expo-sqlite';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Easing,
  Platform,
  Pressable,
  SafeAreaView,
  StatusBar as NativeStatusBar,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import type { DbAdapter } from './src/db/adapter';
import { createExpoDbAdapter } from './src/db/expoAdapter';
import { initializeDatabase } from './src/db/schemaSql';
import type { ProductivityStats } from './src/domain/productivity';
import type {
  Bilan,
  DisponibiliteHabituelle,
  Objectif,
  Preference,
  StatutTache,
  Tache,
  Utilisateur,
} from './src/domain/types';
import {
  listRecentBilans,
  getDailyBilanSnapshot,
  getProductivityStatsForRange,
  saveDailyBilan,
  type DailyBilanSnapshot,
} from './src/repositories/bilanRepository';
import {
  createObjectif,
  getStatsForObjectif,
  listObjectifs,
  softDeleteObjectif,
  updateObjectif,
} from './src/repositories/objectifRepository';
import {
  activateProgramme,
  createEtape,
  createProgramme,
  getActiveProgramme,
  getEtapesForProgramme,
  listProgrammesForObjectif,
  refuseProgramme,
  softDeleteEtape,
  updateEtapeStatut,
  type Etape,
  type ProgrammeWithEtapes,
} from './src/repositories/programmeRepository';
import {
  listRecommandations,
  type RecommandationIA,
} from './src/repositories/recommandationRepository';
import { countPendingSyncOperations } from './src/repositories/syncOutbox';
import {
  changeTacheStatut,
  createTache,
  listHistoriqueTache,
  listOverdueTaches,
  listTachesByDate,
  listUpcomingTaches,
  postponeTache,
  softDeleteTache,
  updateTache,
} from './src/repositories/tacheRepository';
import {
  addDisponibilite,
  ensureLocalUserAndPreferences,
  listDisponibilites,
  softDeleteDisponibilite,
  updatePreferences,
  updateUserName,
} from './src/repositories/userRepository';
import { AssistantScreen } from './src/screens/AssistantScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LockScreen } from './src/screens/LockScreen';
import { ObjectivesScreen } from './src/screens/ObjectivesScreen';
import { PlanningScreen } from './src/screens/PlanningScreen';
import { ProgrammeScreen } from './src/screens/ProgrammeScreen';
import { ReviewsScreen } from './src/screens/ReviewsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import {
  authenticateWithBiometrics,
  canUseBiometrics,
  configurePin,
  disablePin,
  isBiometricEnabled,
  isPinConfigured,
  recoverWithCode,
  setBiometricEnabled,
  verifyPin,
} from './src/services/lockService';
import {
  clearAuthToken,
  getStoredApiUrl,
  getStoredAuthToken,
  saveApiUrl,
  saveAuthToken,
} from './src/services/authSessionService';
import {
  acceptAndApplyAiReajustement,
  analyzeAndSaveRecommendations,
  decideRecommendation,
  generateAiProgrammeProposition,
  proposeAiReajustement,
  saveAiProgrammePropositionLocally,
  sendAiChatMessage,
} from './src/services/aiService';
import { syncDailyReviewNotification } from './src/services/notificationService';
import {
  getLastPullAt,
  listSyncConflicts,
  loginRemoteAccount,
  pushAndPullSync,
  registerRemoteAccount,
} from './src/services/syncService';
import { darkPalette, lightPalette } from './src/theme/colors';
import { addDaysToIsoDate, formatLocalDate } from './src/utils/id';

type TabKey = 'home' | 'objectives' | 'planning' | 'reviews' | 'assistant' | 'settings';
type DrillKey = { screen: 'programme'; objectifId: string } | null;

const TAB_LABELS: Array<{ key: TabKey; label: string; icon: string }> = [
  { key: 'home', label: 'Accueil', icon: '⌂' },
  { key: 'objectives', label: 'Objectifs', icon: '◎' },
  { key: 'planning', label: 'Planning', icon: '▦' },
  { key: 'reviews', label: 'Bilans', icon: '◷' },
  { key: 'assistant', label: 'Assistant', icon: '✦' },
  { key: 'settings', label: 'Réglages', icon: '⚙' },
];

export default function App() {
  const systemScheme = useColorScheme();
  const dbRef = useRef<DbAdapter | null>(null);
  const backgroundAtRef = useRef<number | null>(null);
  const screenTransition = useRef(new Animated.Value(1)).current;

  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const [pinConfigured, setPinConfigured] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricActive, setBiometricActive] = useState(false);

  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [drill, setDrill] = useState<DrillKey>(null);
  const [user, setUser] = useState<Utilisateur | null>(null);
  const [preference, setPreference] = useState<Preference | null>(null);
  const [objectifs, setObjectifs] = useState<Objectif[]>([]);
  const [todayTasks, setTodayTasks] = useState<Tache[]>([]);
  const [tomorrowTasks, setTomorrowTasks] = useState<Tache[]>([]);
  const [overdueTasks, setOverdueTasks] = useState<Tache[]>([]);
  const [weekTasks, setWeekTasks] = useState<Tache[]>([]);
  const [bilanSnapshot, setBilanSnapshot] = useState<DailyBilanSnapshot | null>(null);
  const [recentBilans, setRecentBilans] = useState<Bilan[]>([]);
  const [stats30, setStats30] = useState<ProductivityStats | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);
  const [recommendations, setRecommendations] = useState<RecommandationIA[]>([]);
  const [disponibilites, setDisponibilites] = useState<DisponibiliteHabituelle[]>([]);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [apiBaseUrl, setApiBaseUrl] = useState('http://10.0.2.2:8000');
  const [isSyncing, setIsSyncing] = useState(false);
  // État drill-down programme
  const [drillProgrammes, setDrillProgrammes] = useState<Awaited<ReturnType<typeof listProgrammesForObjectif>>>([]);
  const [drillActiveProgramme, setDrillActiveProgramme] = useState<ProgrammeWithEtapes | null>(null);

  const today = formatLocalDate();
  const tomorrow = addDaysToIsoDate(today, 1);
  const thirtyDaysAgo = addDaysToIsoDate(today, -30);

  // Lundi de la semaine courante → dimanche
  const weekStart = (() => {
    const d = new Date(today);
    const day = d.getDay(); // 0=dim, 1=lun…
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return d.toISOString().slice(0, 10);
  })();
  const weekEnd = addDaysToIsoDate(weekStart, 6);

  const refreshDrill = useCallback(
    async (db: DbAdapter, objectifId: string) => {
      const [progs, active] = await Promise.all([
        listProgrammesForObjectif(db, objectifId),
        getActiveProgramme(db, objectifId),
      ]);
      let activeWithEtapes: ProgrammeWithEtapes | null = null;
      if (active) {
        const etapes = await getEtapesForProgramme(db, active.id_programme);
        activeWithEtapes = { programme: active, etapes };
      }
      setDrillProgrammes(progs);
      setDrillActiveProgramme(activeWithEtapes);
    },
    []
  );

  const refreshData = useCallback(
    async (db: DbAdapter, currentUserId: string) => {
      const [objs, tToday, tTomorrow, tOverdue, tWeek, snap, bilans, stats, syncCount, conflicts, lastPull, recs, dispos] =
        await Promise.all([
          listObjectifs(db, currentUserId),
          listTachesByDate(db, currentUserId, today),
          listTachesByDate(db, currentUserId, tomorrow),
          listOverdueTaches(db, currentUserId, today),
          listUpcomingTaches(db, currentUserId, weekStart, weekEnd),
          getDailyBilanSnapshot(db, currentUserId, today),
          listRecentBilans(db, currentUserId, 100),
          getProductivityStatsForRange(db, currentUserId, thirtyDaysAgo, today),
          countPendingSyncOperations(db, currentUserId),
          listSyncConflicts(db, currentUserId),
          getLastPullAt(db),
          listRecommandations(db, currentUserId),
          listDisponibilites(db, currentUserId),
        ]);

      setObjectifs(objs);
      setTodayTasks(tToday);
      setTomorrowTasks(tTomorrow);
      setOverdueTasks(tOverdue);
      setWeekTasks(tWeek);
      setBilanSnapshot(snap);
      setRecentBilans(bilans);
      setStats30(stats);
      setPendingSyncCount(syncCount);
      setConflictCount(conflicts.length);
      setLastSyncAt(lastPull);
      setRecommendations(recs);
      setDisponibilites(dispos);
    },
    [thirtyDaysAgo, today, tomorrow, weekStart, weekEnd]
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      const sqliteDb = await SQLite.openDatabaseAsync('moncap.db');
      const adapter = createExpoDbAdapter(sqliteDb);
      await initializeDatabase(adapter);
      const profile = await ensureLocalUserAndPreferences(adapter);

      const [hasPin, bioAvail, bioEnabled, storedToken, storedUrl] = await Promise.all([
        isPinConfigured(),
        canUseBiometrics(),
        isBiometricEnabled(),
        getStoredAuthToken(),
        getStoredApiUrl(),
      ]);

      if (!mounted) return;
      dbRef.current = adapter;
      setUser(profile.utilisateur);
      setPreference(profile.preference);
      setPinConfigured(hasPin);
      setBiometricAvailable(bioAvail);
      setBiometricActive(bioEnabled);
      setAuthToken(storedToken);
      setApiBaseUrl(storedUrl);
      setLocked(hasPin);

      await refreshData(adapter, profile.utilisateur.id_utilisateur);
      await syncDailyReviewNotification(profile.preference).catch(() => {});
      if (mounted) setReady(true);
    })();
    return () => {
      mounted = false;
    };
  }, [refreshData]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') {
        backgroundAtRef.current = Date.now();
      } else if (
        nextState === 'active' &&
        pinConfigured &&
        backgroundAtRef.current !== null
      ) {
        setLocked(true);
        backgroundAtRef.current = null;
      }
    });

    return () => sub.remove();
  }, [pinConfigured]);

  const useDark =
    preference?.theme === 'sombre' ||
    (preference?.theme !== 'clair' && systemScheme === 'dark');
  const palette = useDark ? darkPalette : lightPalette;

  useEffect(() => {
    screenTransition.setValue(0);
    Animated.timing(screenTransition, {
      toValue: 1,
      duration: 190,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [activeTab, drill?.screen, screenTransition]);

  const safeRootStyle = {
    flex: 1,
    backgroundColor: palette.background,
    paddingTop: Platform.OS === 'android' ? (NativeStatusBar.currentHeight ?? 0) : 0,
  } as const;

  if (!ready || !user || !preference || !dbRef.current) {
    return (
      <SafeAreaView style={[styles.loader, safeRootStyle]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </SafeAreaView>
    );
  }

  const db = dbRef.current;

  if (locked) {
    return (
      <SafeAreaView style={safeRootStyle}>
        <LockScreen
          palette={palette}
          biometricAvailable={biometricAvailable && biometricActive}
          onVerifyPin={async (pin) => {
            const ok = await verifyPin(pin);
            if (ok) setLocked(false);
            return ok;
          }}
          onRecoverWithCode={async (code) => {
            const ok = await recoverWithCode(code);
            if (ok) {
              setPinConfigured(false);
              setBiometricActive(false);
              setLocked(false);
            }
            return ok;
          }}
          onBiometricUnlock={async () => {
            const ok = await authenticateWithBiometrics();
            if (ok) setLocked(false);
          }}
        />
        <StatusBar style={useDark ? 'light' : 'dark'} translucent={Platform.OS === 'android'} backgroundColor="transparent" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={safeRootStyle}>
      <Animated.View
        style={{
          flex: 1,
          opacity: screenTransition,
          transform: [{
            translateY: screenTransition.interpolate({
              inputRange: [0, 1],
              outputRange: [8, 0],
            }),
          }],
        }}
      >
        {activeTab === 'home' ? (
          <HomeScreen
            palette={palette}
            user={user}
            today={today}
            todayTasks={todayTasks}
            overdueTasks={overdueTasks}
            activeObjectives={objectifs.filter((o) => o.statut === 'actif')}
            stats={stats30}
            onNavigateTab={setActiveTab}
          />
        ) : null}

        {activeTab === 'objectives' ? (
          drill?.screen === 'programme' ? (
            <ProgrammeScreen
              palette={palette}
              objectif={objectifs.find((o) => o.id_objectif === drill.objectifId)!}
              programmes={drillProgrammes}
              activeProgramme={drillActiveProgramme}
              onCreateProgramme={async (activateImmediately) => {
                await createProgramme(db, user.id_utilisateur, {
                  id_objectif: drill.objectifId,
                  activateImmediately,
                });
                await refreshDrill(db, drill.objectifId);
                await refreshData(db, user.id_utilisateur);
              }}
              onActivateProgramme={async (programmeId) => {
                await activateProgramme(db, user.id_utilisateur, programmeId);
                await refreshDrill(db, drill.objectifId);
              }}
              onRefuseProgramme={async (programmeId) => {
                await refuseProgramme(db, user.id_utilisateur, programmeId);
                await refreshDrill(db, drill.objectifId);
              }}
              onAddEtape={async (input) => {
                if (!drillActiveProgramme) return;
                await createEtape(db, user.id_utilisateur, {
                  ...input,
                  id_programme: drillActiveProgramme.programme.id_programme,
                });
                await refreshDrill(db, drill.objectifId);
              }}
              onUpdateEtapeStatut={async (etapeId, statut) => {
                await updateEtapeStatut(db, user.id_utilisateur, etapeId, statut);
                await refreshDrill(db, drill.objectifId);
              }}
              onDeleteEtape={async (etapeId) => {
                await softDeleteEtape(db, user.id_utilisateur, etapeId);
                await refreshDrill(db, drill.objectifId);
              }}
              onBack={() => setDrill(null)}
            />
          ) : (
            <ObjectivesScreen
              palette={palette}
              objectifs={objectifs}
              onCreateObjectif={async (input) => {
                await createObjectif(db, user.id_utilisateur, input);
                await refreshData(db, user.id_utilisateur);
              }}
              onUpdateStatus={async (id, statut) => {
                await updateObjectif(db, user.id_utilisateur, id, { statut });
                await refreshData(db, user.id_utilisateur);
              }}
              onUpdateProgression={async (id, progression_pourcent) => {
                await updateObjectif(db, user.id_utilisateur, id, { progression_pourcent });
                await refreshData(db, user.id_utilisateur);
              }}
              onDeleteObjectif={async (id) => {
                await softDeleteObjectif(db, user.id_utilisateur, id);
                await refreshData(db, user.id_utilisateur);
              }}
              onOpenProgramme={async (objectifId) => {
                await refreshDrill(db, objectifId);
                setDrill({ screen: 'programme', objectifId });
              }}
              onLoadStats={(objectifId) =>
                getStatsForObjectif(db, user.id_utilisateur, objectifId)
              }
            />
          )
        ) : null}

        {activeTab === 'planning' ? (
          <PlanningScreen
            palette={palette}
            today={today}
            todayTasks={todayTasks}
            tomorrowTasks={tomorrowTasks}
            overdueTasks={overdueTasks}
            weekTasks={weekTasks}
            objectives={objectifs}
            onCreateTache={async (input) => {
              await createTache(db, user.id_utilisateur, input);
              await refreshData(db, user.id_utilisateur);
            }}
            onChangeStatut={async (id, statut: StatutTache) => {
              await changeTacheStatut(db, user.id_utilisateur, id, statut);
              await refreshData(db, user.id_utilisateur);
            }}
            onUpdateTache={async (id, patch) => {
              await updateTache(db, user.id_utilisateur, id, patch);
              await refreshData(db, user.id_utilisateur);
            }}
            onPostpone={async (id, date, heure) => {
              await postponeTache(db, user.id_utilisateur, id, date, heure, 'Report');
              await refreshData(db, user.id_utilisateur);
            }}
            onDeleteTache={async (id) => {
              await softDeleteTache(db, user.id_utilisateur, id);
              await refreshData(db, user.id_utilisateur);
            }}
            onLoadHistorique={(tacheId) => listHistoriqueTache(db, tacheId)}
          />
        ) : null}

        {activeTab === 'reviews' ? (
          <ReviewsScreen
            palette={palette}
            today={today}
            snapshot={bilanSnapshot}
            stats30Days={stats30}
            recentBilans={recentBilans}
            onSaveBilan={async (input) => {
              await saveDailyBilan(db, user.id_utilisateur, today, input);
              await refreshData(db, user.id_utilisateur);
            }}
            onLoadBilanSnapshot={(date) => getDailyBilanSnapshot(db, user.id_utilisateur, date)}
          />
        ) : null}

        {activeTab === 'assistant' ? (
          <AssistantScreen
            palette={palette}
            iaActive={preference.ia_active === 1}
            isConnected={Boolean(authToken)}
            activeObjectives={objectifs.filter((o) => o.statut === 'actif')}
            recommendations={recommendations}
            onEnableIa={async () => {
              const updated = await updatePreferences(db, user.id_utilisateur, { ia_active: 1 });
              setPreference(updated);
              await refreshData(db, user.id_utilisateur);
            }}
            onOpenSettings={() => setActiveTab('settings')}
            onSendChat={async (message, idConversation) => {
              if (!authToken) throw new Error('Connexion requise.');
              return sendAiChatMessage({
                apiBaseUrl,
                token: authToken,
                message,
                idConversation,
              });
            }}
            onGenerateProposition={async (input) => {
              if (!authToken) throw new Error('Connexion requise.');
              return generateAiProgrammeProposition({
                apiBaseUrl,
                token: authToken,
                ...input,
              });
            }}
            onSavePropositionToObjective={async (objectifId, proposition) => {
              await saveAiProgrammePropositionLocally(
                db,
                user.id_utilisateur,
                objectifId,
                proposition
              );
              await refreshData(db, user.id_utilisateur);
              await refreshDrill(db, objectifId);
              setActiveTab('objectives');
              setDrill({ screen: 'programme', objectifId });
            }}
            onAnalyzeRecommendations={async () => {
              if (!authToken) throw new Error('Connexion requise.');
              await analyzeAndSaveRecommendations(db, user.id_utilisateur, {
                apiBaseUrl,
                token: authToken,
              });
              await refreshData(db, user.id_utilisateur);
            }}
            onDecideRecommendation={async (idRecommandation, statut) => {
              if (!authToken) throw new Error('Connexion requise.');
              await decideRecommendation(db, user.id_utilisateur, {
                apiBaseUrl,
                token: authToken,
                idRecommandation,
                statut,
              });
              await refreshData(db, user.id_utilisateur);
            }}
            onProposeReajustement={async (objectifId) => {
              if (!authToken) throw new Error('Connexion requise.');
              return proposeAiReajustement({
                apiBaseUrl,
                token: authToken,
                idObjectif: objectifId,
                dateReference: today,
              });
            }}
            onApplyReajustement={async (proposal) => {
              if (!authToken) throw new Error('Connexion requise.');
              const res = await acceptAndApplyAiReajustement(db, user.id_utilisateur, {
                apiBaseUrl,
                token: authToken,
                proposal,
              });
              await refreshData(db, user.id_utilisateur);
              Alert.alert(
                'Réajustement appliqué',
                `Programme v${res.nouveauProgramme.numero_version} activé (${res.tachesCreees.length} tâche(s) replanifiée(s)).`
              );
            }}
          />
        ) : null}

        {activeTab === 'settings' ? (
          <SettingsScreen
            palette={palette}
            user={user}
            preference={preference}
            disponibilites={disponibilites}
            pendingSyncCount={pendingSyncCount}
            conflictCount={conflictCount}
            lastSyncAt={lastSyncAt}
            apiBaseUrl={apiBaseUrl}
            isConnected={Boolean(authToken)}
            isSyncing={isSyncing}
            pinConfigured={pinConfigured}
            biometricAvailable={biometricAvailable}
            biometricEnabled={biometricActive}
            onUpdateProfile={async (nom, prenom) => {
              const updated = await updateUserName(db, user.id_utilisateur, nom, prenom);
              setUser(updated);
              await refreshData(db, user.id_utilisateur);
            }}
            onUpdatePreferences={async (patch) => {
              const updated = await updatePreferences(db, user.id_utilisateur, patch);
              setPreference(updated);
              await syncDailyReviewNotification(updated).catch(() => {});
              await refreshData(db, user.id_utilisateur);
            }}
            onAddDisponibilite={async (input) => {
              await addDisponibilite(db, user.id_utilisateur, input);
              await refreshData(db, user.id_utilisateur);
            }}
            onDeleteDisponibilite={async (id) => {
              await softDeleteDisponibilite(db, user.id_utilisateur, id);
              await refreshData(db, user.id_utilisateur);
            }}
            onSaveApiUrl={async (url) => {
              const normalized = await saveApiUrl(url);
              setApiBaseUrl(normalized);
              Alert.alert('Serveur', `URL enregistrée : ${normalized}`);
            }}
            onRegisterRemote={async (input) => {
              const { token, utilisateur: migrated } = await registerRemoteAccount(
                db,
                user.id_utilisateur,
                { apiBaseUrl, ...input }
              );
              await saveAuthToken(token);
              setAuthToken(token);
              setUser(migrated);
              const res = await pushAndPullSync(db, migrated.id_utilisateur, { apiBaseUrl, token });
              await refreshData(db, migrated.id_utilisateur);
              Alert.alert(
                'Compte créé',
                `Données migrées (${res.pushed} élément(s) synchronisé(s)).`
              );
            }}
            onLoginRemote={async (input) => {
              const { token, utilisateur: migrated } = await loginRemoteAccount(
                db,
                user.id_utilisateur,
                { apiBaseUrl, ...input }
              );
              await saveAuthToken(token);
              setAuthToken(token);
              setUser(migrated);
              const res = await pushAndPullSync(db, migrated.id_utilisateur, { apiBaseUrl, token });
              await refreshData(db, migrated.id_utilisateur);
              Alert.alert(
                'Connecté',
                `Synchronisation terminée (${res.pushed} envoyé(s), ${res.pulledObjectifs + res.pulledTaches} reçu(s)).`
              );
            }}
            onSyncNow={async () => {
              if (!authToken) return;
              setIsSyncing(true);
              try {
                const res = await pushAndPullSync(db, user.id_utilisateur, {
                  apiBaseUrl,
                  token: authToken,
                });
                await refreshData(db, user.id_utilisateur);
                Alert.alert(
                  'Synchronisation',
                  `Envoyés : ${res.pushed} • Reçus : ${res.pulledObjectifs + res.pulledTaches} • Conflits : ${res.conflicts.length}`
                );
              } catch (err) {
                Alert.alert(
                  'Synchronisation',
                  err instanceof Error ? err.message : 'Erreur réseau'
                );
              } finally {
                setIsSyncing(false);
              }
            }}
            onLogoutRemote={async () => {
              await clearAuthToken();
              setAuthToken(null);
            }}
            onConfigurePin={async (pin) => {
              const recovery = await configurePin(pin);
              setPinConfigured(true);
              return recovery;
            }}
            onDisablePin={async () => {
              await disablePin();
              setPinConfigured(false);
              setBiometricActive(false);
            }}
            onToggleBiometric={async (enabled) => {
              await setBiometricEnabled(enabled);
              setBiometricActive(enabled);
            }}
          />
        ) : null}
      </Animated.View>

      <View style={[styles.tabBar, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        {TAB_LABELS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="button"
              accessibilityLabel={tab.label}
              onPress={() => {
                setDrill(null);
                setActiveTab(tab.key);
              }}
              style={styles.tabItem}
            >
              <View style={[
                styles.tabIconWrap,
                { backgroundColor: active ? palette.surfaceAlt : 'transparent' },
              ]}>
                <Text style={{
                  color: active ? palette.primary : palette.textMuted,
                  fontSize: 19,
                  fontWeight: active ? '800' : '500',
                }}>
                  {tab.icon}
                </Text>
              </View>
              <Text
                numberOfLines={1}
                style={{
                  color: active ? palette.primary : palette.textMuted,
                  fontWeight: active ? '800' : '600',
                  fontSize: 9,
                }}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <StatusBar style={useDark ? 'light' : 'dark'} translucent={Platform.OS === 'android'} backgroundColor="transparent" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loader: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 7,
    paddingBottom: 8,
    paddingHorizontal: 4,
    shadowColor: '#17213B',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 12,
  },
  tabItem: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 1,
  },
  tabIconWrap: {
    width: 42,
    height: 27,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
