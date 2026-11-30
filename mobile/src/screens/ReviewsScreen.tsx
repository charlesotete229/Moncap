import React, { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ProductivityStats } from '../domain/productivity';
import type { Bilan, StatutEvaluationBilan } from '../domain/types';
import type { DailyBilanSnapshot, EvaluationInput } from '../repositories/bilanRepository';
import type { Palette } from '../theme/colors';

type ReviewsTab = 'today' | 'history';

interface ReviewsScreenProps {
  palette: Palette;
  today: string;
  snapshot: DailyBilanSnapshot | null;
  stats30Days: ProductivityStats | null;
  recentBilans: Bilan[];
  onSaveBilan: (input: {
    commentaireGeneral: string;
    valider: boolean;
    evaluations: EvaluationInput[];
  }) => Promise<void>;
  onLoadBilanSnapshot: (date: string) => Promise<DailyBilanSnapshot>;
}

const CHOICES: Array<{ key: StatutEvaluationBilan; label: string }> = [
  { key: 'terminee', label: 'Terminée' },
  { key: 'partiellement_realisee', label: 'Partielle' },
  { key: 'non_realisee', label: 'Non faite' },
  { key: 'reportee', label: 'Reporter' },
];

const STATUT_BILAN_COLOR: Record<string, string> = {
  valide: '#16a34a',
  brouillon: '#d97706',
};

export function ReviewsScreen({
  palette,
  today,
  snapshot,
  stats30Days,
  recentBilans,
  onSaveBilan,
  onLoadBilanSnapshot,
}: ReviewsScreenProps) {
  const [tab, setTab] = useState<ReviewsTab>('today');
  const [choices, setChoices] = useState<Record<string, StatutEvaluationBilan>>({});
  // Date de report par tâche — vide = J+1 automatique
  const [reportDates, setReportDates] = useState<Record<string, string>>({});
  const [commentaireGeneral, setCommentaireGeneral] = useState('');
  const [selectedBilan, setSelectedBilan] = useState<{ date: string; snap: DailyBilanSnapshot } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (!snapshot) return;
    const initial: Record<string, StatutEvaluationBilan> = {};
    for (const ev of snapshot.evaluations) {
      initial[ev.id_tache] = ev.statut_evalue;
    }
    for (const task of snapshot.taches) {
      if (!initial[task.id_tache]) {
        if (task.statut === 'terminee') initial[task.id_tache] = 'terminee';
        else if (task.statut === 'partiellement_realisee')
          initial[task.id_tache] = 'partiellement_realisee';
        else if (task.statut === 'non_realisee') initial[task.id_tache] = 'non_realisee';
      }
    }
    setChoices(initial);
    setCommentaireGeneral(snapshot.bilan?.commentaire_general ?? '');
  }, [snapshot]);

  const handleValidate = async (valider: boolean) => {
    if (!snapshot) return;
    const evaluations: EvaluationInput[] = [];
    for (const task of snapshot.taches) {
      const selected = choices[task.id_tache];
      if (selected) {
        evaluations.push({
          id_tache: task.id_tache,
          statut_evalue: selected,
          // Si reportée et qu'une date est saisie, on l'utilise ; sinon J+1 auto (géré par le repo)
          nouvelle_date_report:
            selected === 'reportee' && reportDates[task.id_tache]?.trim()
              ? reportDates[task.id_tache]!.trim()
              : undefined,
        });
      }
    }
    try {
      await onSaveBilan({ commentaireGeneral, valider, evaluations });
      Alert.alert('Bilan', valider ? 'Bilan validé.' : 'Brouillon enregistré.');
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Erreur inconnue');
    }
  };

  const handleOpenBilan = async (bilan: Bilan) => {
    if (historyLoading) return;
    setHistoryLoading(true);
    try {
      const snap = await onLoadBilanSnapshot(bilan.date_bilan);
      setSelectedBilan({ date: bilan.date_bilan, snap });
    } catch (err) {
      Alert.alert('Historique', err instanceof Error ? err.message : 'Impossible de charger ce bilan.');
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      {/* Tabs */}
      <View style={styles.tabsRow}>
        <Pressable
          onPress={() => { setTab('today'); setSelectedBilan(null); }}
          style={[styles.tabBtn, { backgroundColor: tab === 'today' ? palette.primary : palette.surface }]}
        >
          <Text style={{ color: tab === 'today' ? palette.primaryText : palette.text, fontSize: 13, fontWeight: '600' }}>
            Bilan du jour
          </Text>
        </Pressable>
        <Pressable
          onPress={() => { setTab('history'); setSelectedBilan(null); }}
          style={[styles.tabBtn, { backgroundColor: tab === 'history' ? palette.primary : palette.surface }]}
        >
          <Text style={{ color: tab === 'history' ? palette.primaryText : palette.text, fontSize: 13, fontWeight: '600' }}>
            Historique ({recentBilans.length})
          </Text>
        </Pressable>
      </View>

      {tab === 'today' ? (
        <>
          <Text style={[styles.title, { color: palette.text }]}>Bilan du {today}</Text>

          {/* Stats 30 jours */}
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>Productivité — 30 derniers jours</Text>
            <Text style={[styles.meta, { color: palette.textMuted }]}>
              Taux pondéré :{' '}
              <Text style={{ fontWeight: '700', color: palette.text }}>
                {stats30Days?.tauxRealisationPondere != null
                  ? `${stats30Days.tauxRealisationPondere}%`
                  : '—'}
              </Text>
              {'  •  '}Taux de report :{' '}
              <Text style={{ fontWeight: '700', color: palette.text }}>
                {stats30Days?.tauxReport != null ? `${stats30Days.tauxReport}%` : '0%'}
              </Text>
            </Text>
            <View style={styles.kpiRow}>
              <View style={[styles.kpiBox, { borderColor: palette.border }]}>
                <Text style={[styles.kpiVal, { color: palette.success }]}>{stats30Days?.terminees ?? 0}</Text>
                <Text style={[styles.kpiLbl, { color: palette.textMuted }]}>Terminées</Text>
              </View>
              <View style={[styles.kpiBox, { borderColor: palette.border }]}>
                <Text style={[styles.kpiVal, { color: palette.warning }]}>{stats30Days?.partielles ?? 0}</Text>
                <Text style={[styles.kpiLbl, { color: palette.textMuted }]}>Partielles</Text>
              </View>
              <View style={[styles.kpiBox, { borderColor: palette.border }]}>
                <Text style={[styles.kpiVal, { color: palette.danger }]}>{stats30Days?.nonRealisees ?? 0}</Text>
                <Text style={[styles.kpiLbl, { color: palette.textMuted }]}>Non faites</Text>
              </View>
              <View style={[styles.kpiBox, { borderColor: palette.border }]}>
                <Text style={[styles.kpiVal, { color: palette.textMuted }]}>{stats30Days?.reportees ?? 0}</Text>
                <Text style={[styles.kpiLbl, { color: palette.textMuted }]}>Reportées</Text>
              </View>
            </View>
          </View>

          {/* Tâches du jour */}
          {!snapshot || snapshot.taches.length === 0 ? (
            <Text style={[styles.empty, { color: palette.textMuted }]}>
              Aucune tâche prévue pour aujourd'hui.
            </Text>
          ) : (
            snapshot.taches.map((task) => {
              const current = choices[task.id_tache];
              return (
                <View
                  key={task.id_tache}
                  style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
                >
                  <Text style={[styles.taskTitle, { color: palette.text }]}>{task.titre}</Text>
                  {task.heure_debut ? (
                    <Text style={[styles.meta, { color: palette.textMuted }]}>{task.heure_debut}</Text>
                  ) : null}
                  <View style={styles.choicesRow}>
                    {CHOICES.map((c) => {
                      const active = current === c.key;
                      return (
                        <Pressable
                          key={c.key}
                          onPress={() => setChoices((prev) => ({ ...prev, [task.id_tache]: c.key }))}
                          style={[styles.choiceBtn, { backgroundColor: active ? palette.primary : palette.surfaceAlt }]}
                        >
                          <Text style={{ color: active ? palette.primaryText : palette.text, fontSize: 12, fontWeight: '600' }}>
                            {c.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {/* Champ date libre si l'option "Reporter" est active (RM-10) */}
                  {current === 'reportee' ? (
                    <View style={styles.reportRow}>
                      <Text style={{ color: palette.textMuted, fontSize: 12 }}>Reporter au :</Text>
                      <TextInput
                        value={reportDates[task.id_tache] ?? ''}
                        onChangeText={(v) =>
                          setReportDates((prev) => ({ ...prev, [task.id_tache]: v }))
                        }
                        placeholder={`J+1 auto`}
                        placeholderTextColor={palette.textMuted}
                        style={[
                          styles.reportInput,
                          { color: palette.text, borderColor: palette.warning },
                        ]}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })
          )}

          {/* Commentaire + validation */}
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>Commentaire du jour</Text>
            <TextInput
              value={commentaireGeneral}
              onChangeText={setCommentaireGeneral}
              placeholder="Notes sur la journée, blocages, réussites..."
              placeholderTextColor={palette.textMuted}
              multiline
              style={[styles.input, { color: palette.text, borderColor: palette.border }]}
            />
            <View style={styles.actionsRow}>
              <Pressable
                onPress={() => handleValidate(false)}
                style={[styles.secondaryBtn, { borderColor: palette.border }]}
              >
                <Text style={{ color: palette.text, fontWeight: '600' }}>Brouillon</Text>
              </Pressable>
              <Pressable
                onPress={() => handleValidate(true)}
                style={[styles.primaryBtn, { backgroundColor: palette.success }]}
              >
                <Text style={{ color: '#fff', fontWeight: '700' }}>Valider le bilan</Text>
              </Pressable>
            </View>
          </View>
        </>
      ) : (
        /* ── HISTORIQUE ── */
        selectedBilan ? (
          <>
            <Pressable onPress={() => setSelectedBilan(null)} style={styles.backRow}>
              <Text style={[styles.backText, { color: palette.primary }]}>← Retour à l'historique</Text>
            </Pressable>
            <Text style={[styles.title, { color: palette.text }]}>Bilan du {selectedBilan.date}</Text>
            <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <Text style={[styles.sectionTitle, { color: palette.text }]}>
                Statut : {selectedBilan.snap.bilan?.statut_bilan ?? '—'}
              </Text>
              {selectedBilan.snap.bilan?.commentaire_general ? (
                <Text style={[styles.meta, { color: palette.textMuted }]}>
                  {selectedBilan.snap.bilan.commentaire_general}
                </Text>
              ) : null}
            </View>
            {selectedBilan.snap.evaluations.length === 0 ? (
              <Text style={[styles.empty, { color: palette.textMuted }]}>Aucune évaluation enregistrée.</Text>
            ) : (
              selectedBilan.snap.evaluations.map((ev) => {
                const tache = selectedBilan.snap.taches.find((t) => t.id_tache === ev.id_tache);
                return (
                  <View key={ev.id_evaluation} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                    <Text style={[styles.taskTitle, { color: palette.text }]}>
                      {tache?.titre ?? ev.id_tache}
                    </Text>
                    <Text style={[styles.meta, { color: palette.textMuted }]}>
                      Évaluation : <Text style={{ fontWeight: '700', color: palette.text }}>{ev.statut_evalue}</Text>
                      {ev.commentaire ? `  •  ${ev.commentaire}` : ''}
                    </Text>
                  </View>
                );
              })
            )}
          </>
        ) : (
          <>
            <Text style={[styles.title, { color: palette.text }]}>Historique des bilans</Text>
            <Text style={[styles.meta, { color: palette.textMuted }]}>Sélectionne une date pour consulter le bilan et les évaluations enregistrées.</Text>
            {historyLoading ? <Text style={[styles.empty, { color: palette.textMuted }]}>Chargement du bilan…</Text> : null}
            {recentBilans.length === 0 ? (
              <Text style={[styles.empty, { color: palette.textMuted }]}>
                Aucun bilan enregistré pour le moment.
              </Text>
            ) : (
              recentBilans.map((b) => (
                <Pressable
                  key={b.id_bilan}
                  onPress={() => handleOpenBilan(b)}
                  style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={[styles.bilanDate, { color: palette.text }]}>{b.date_bilan}</Text>
                    <Text style={[styles.bilanStatut, { color: STATUT_BILAN_COLOR[b.statut_bilan] ?? palette.textMuted }]}>
                      {b.statut_bilan}
                    </Text>
                  </View>
                  {b.commentaire_general ? (
                    <Text style={[styles.meta, { color: palette.textMuted }]} numberOfLines={2}>
                      {b.commentaire_general}
                    </Text>
                  ) : null}
                </Pressable>
              ))
            )}
          </>
        )
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 32, gap: 16 },
  tabsRow: { flexDirection: 'row', gap: 8 },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  title: { fontSize: 25, fontWeight: '800', letterSpacing: -0.4 },
  card: { borderRadius: 18, padding: 16, borderWidth: 1, gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  meta: { fontSize: 13 },
  empty: { fontSize: 14, textAlign: 'center', paddingVertical: 20 },
  taskTitle: { fontSize: 15, fontWeight: '700' },
  choicesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choiceBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  actionsRow: { flexDirection: 'row', gap: 10 },
  secondaryBtn: { flex: 1, borderWidth: 1, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  primaryBtn: { flex: 2, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  kpiRow: { flexDirection: 'row', gap: 8 },
  kpiBox: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 8, alignItems: 'center' },
  kpiVal: { fontSize: 18, fontWeight: '700' },
  kpiLbl: { fontSize: 10, marginTop: 2, textAlign: 'center' },
  backRow: { flexDirection: 'row', alignItems: 'center' },
  backText: { fontSize: 14, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bilanDate: { fontSize: 15, fontWeight: '700' },
  bilanStatut: { fontSize: 12, fontWeight: '600' },
  reportRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  reportInput: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 13 },
});
