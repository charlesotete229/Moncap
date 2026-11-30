import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { HistoriqueTache, Objectif, Priorite, StatutTache, Tache } from '../domain/types';
import type { UpdateTacheInput } from '../repositories/tacheRepository';
import type { Palette } from '../theme/colors';
import { addDaysToIsoDate } from '../utils/id';
import { TaskDetailScreen } from './TaskDetailScreen';

interface PlanningScreenProps {
  palette: Palette;
  today: string;
  todayTasks: Tache[];
  tomorrowTasks: Tache[];
  overdueTasks: Tache[];
  weekTasks: Tache[];        // lundi → dimanche de la semaine courante
  objectives: Objectif[];
  onCreateTache: (input: {
    titre: string;
    date_prevue: string;
    heure_debut: string | null;
    duree_estimee: number | null;
    priorite: Priorite;
    id_objectif: string | null;
  }) => Promise<void>;
  onChangeStatut: (id: string, statut: StatutTache) => Promise<void>;
  onUpdateTache: (id: string, patch: UpdateTacheInput) => Promise<void>;
  onPostpone: (id: string, date: string, heure?: string | null) => Promise<void>;
  onDeleteTache: (id: string) => Promise<void>;
  onLoadHistorique: (tacheId: string) => Promise<HistoriqueTache[]>;
}

type PlanningView = 'today' | 'tomorrow' | 'week' | 'overdue';

/** Regroupe les tâches d'une vue hebdomadaire par date. */
function groupByDate(taches: Tache[]): Array<{ date: string; items: Tache[] }> {
  const map = new Map<string, Tache[]>();
  for (const t of taches) {
    const d = t.date_prevue ?? 'Sans date';
    const list = map.get(d) ?? [];
    list.push(t);
    map.set(d, list);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, items]) => ({ date, items }));
}

export function PlanningScreen({
  palette,
  today,
  todayTasks,
  tomorrowTasks,
  overdueTasks,
  weekTasks,
  objectives,
  onCreateTache,
  onChangeStatut,
  onUpdateTache,
  onPostpone,
  onDeleteTache,
  onLoadHistorique,
}: PlanningScreenProps) {
  const [view, setView] = useState<PlanningView>('today');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [titre, setTitre] = useState('');
  const [heureDebut, setHeureDebut] = useState('');
  const [duree, setDuree] = useState('30');
  const [priorite, setPriorite] = useState<Priorite>('moyenne');
  const [selectedObjectiveId, setSelectedObjectiveId] = useState<string | null>(null);
  // Détail d'une tâche
  const [detailTache, setDetailTache] = useState<{ tache: Tache; historique: HistoriqueTache[] } | null>(null);

  const tomorrow = addDaysToIsoDate(today, 1);

  const visibleTasks =
    view === 'today' ? todayTasks
    : view === 'tomorrow' ? tomorrowTasks
    : view === 'overdue' ? overdueTasks
    : weekTasks;

  const weekGroups = view === 'week' ? groupByDate(weekTasks) : [];

  const handleSubmit = async () => {
    const cleanTitle = titre.trim();
    if (!cleanTitle) {
      Alert.alert('Nouvelle tâche', 'Saisis un titre avant d’ajouter la tâche.');
      return;
    }
    const cleanTime = heureDebut.trim();
    if (cleanTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(cleanTime)) {
      Alert.alert('Heure invalide', 'Utilise le format 08:30 (heures de 00:00 à 23:59).');
      return;
    }
    const parsedDuree = duree.trim() ? Number(duree.trim()) : null;
    if (parsedDuree !== null && (!Number.isFinite(parsedDuree) || parsedDuree <= 0)) {
      Alert.alert('Durée invalide', 'La durée doit être un nombre de minutes positif.');
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      await onCreateTache({
        titre: cleanTitle,
        date_prevue: view === 'tomorrow' ? tomorrow : today,
        heure_debut: cleanTime || null,
        duree_estimee: parsedDuree,
        priorite,
        id_objectif: selectedObjectiveId,
      });
      setTitre('');
      setHeureDebut('');
      setDuree('30');
      setShowForm(false);
      Alert.alert('Tâche ajoutée', 'La tâche a été enregistrée dans ton planning.');
    } catch (err) {
      Alert.alert('Enregistrement impossible', err instanceof Error ? err.message : 'Une erreur est survenue.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenDetail = async (tache: Tache) => {
    try {
      const historique = await onLoadHistorique(tache.id_tache);
      setDetailTache({ tache, historique });
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Erreur inconnue');
    }
  };

  // ── Détail tâche ──
  if (detailTache) {
    return (
      <TaskDetailScreen
        palette={palette}
        tache={detailTache.tache}
        historique={detailTache.historique}
        objectifs={objectives}
        onUpdate={async (patch) => {
          await onUpdateTache(detailTache.tache.id_tache, patch);
          // Rafraîchir le détail
          const hist = await onLoadHistorique(detailTache.tache.id_tache);
          setDetailTache((prev) => prev ? { ...prev, historique: hist } : null);
        }}
        onChangeStatut={async (statut, commentaire) => {
          await onChangeStatut(detailTache.tache.id_tache, statut);
          setDetailTache(null);
        }}
        onPostpone={async (date, heure) => {
          await onPostpone(detailTache.tache.id_tache, date, heure);
          setDetailTache(null);
        }}
        onDelete={async () => {
          await onDeleteTache(detailTache.tache.id_tache);
          setDetailTache(null);
        }}
        onBack={() => setDetailTache(null)}
      />
    );
  }

  // ── Liste ──
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: palette.text }]}>Planning</Text>
        <Pressable
          onPress={() => setShowForm((v) => !v)}
          style={[styles.addBtn, { backgroundColor: palette.primary }]}
        >
          <Text style={{ color: palette.primaryText, fontWeight: '600' }}>
            {showForm ? 'Fermer' : '+ Nouvelle tâche'}
          </Text>
        </Pressable>
      </View>

      {/* Onglets */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsScroll}>
        <View style={styles.tabsRow}>
          {(
            [
              { key: 'today', label: `Aujourd'hui (${todayTasks.length})` },
              { key: 'tomorrow', label: `Demain (${tomorrowTasks.length})` },
              { key: 'week', label: `Semaine (${weekTasks.length})` },
              { key: 'overdue', label: `En retard (${overdueTasks.length})` },
            ] as const
          ).map((tab) => {
            const active = view === tab.key;
            const danger = tab.key === 'overdue' && overdueTasks.length > 0;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setView(tab.key)}
                style={[
                  styles.tabBtn,
                  {
                    backgroundColor: active
                      ? danger ? palette.danger : palette.primary
                      : palette.surface,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? '#fff' : danger ? palette.danger : palette.text,
                    fontSize: 12,
                    fontWeight: active ? '700' : '500',
                  }}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {/* Formulaire */}
      {showForm ? (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <TextInput
            value={titre}
            onChangeText={setTitre}
            placeholder="Titre de la tâche *"
            placeholderTextColor={palette.textMuted}
            style={[styles.input, { color: palette.text, borderColor: palette.border }]}
          />
          <View style={styles.rowInputs}>
            <TextInput
              value={heureDebut}
              onChangeText={setHeureDebut}
              placeholder="Heure (HH:MM)"
              placeholderTextColor={palette.textMuted}
              style={[styles.input, { flex: 1, color: palette.text, borderColor: palette.border }]}
            />
            <TextInput
              value={duree}
              onChangeText={setDuree}
              keyboardType="number-pad"
              placeholder="Durée (min)"
              placeholderTextColor={palette.textMuted}
              style={[styles.input, { flex: 1, color: palette.text, borderColor: palette.border }]}
            />
          </View>
          <Text style={[styles.label, { color: palette.textMuted }]}>Priorité</Text>
          <View style={styles.chipRow}>
            {(['basse', 'moyenne', 'haute', 'critique'] as const).map((p) => (
              <Pressable
                key={p}
                onPress={() => setPriorite(p)}
                style={[styles.chip, { backgroundColor: priorite === p ? palette.primary : palette.surfaceAlt }]}
              >
                <Text style={{ color: priorite === p ? palette.primaryText : palette.text, fontSize: 12 }}>{p}</Text>
              </Pressable>
            ))}
          </View>
          {objectives.length > 0 ? (
            <>
              <Text style={[styles.label, { color: palette.textMuted }]}>Objectif (optionnel)</Text>
              <View style={styles.chipRow}>
                <Pressable
                  onPress={() => setSelectedObjectiveId(null)}
                  style={[styles.chip, { backgroundColor: selectedObjectiveId === null ? palette.primary : palette.surfaceAlt }]}
                >
                  <Text style={{ color: selectedObjectiveId === null ? palette.primaryText : palette.text, fontSize: 12 }}>Aucun</Text>
                </Pressable>
                {objectives.filter((o) => o.statut === 'actif').map((obj) => (
                  <Pressable
                    key={obj.id_objectif}
                    onPress={() => setSelectedObjectiveId(obj.id_objectif)}
                    style={[styles.chip, { backgroundColor: selectedObjectiveId === obj.id_objectif ? palette.primary : palette.surfaceAlt }]}
                  >
                    <Text style={{ color: selectedObjectiveId === obj.id_objectif ? palette.primaryText : palette.text, fontSize: 12 }}>
                      {obj.titre}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          <Pressable onPress={handleSubmit} disabled={saving} style={[styles.submitBtn, { backgroundColor: palette.success, opacity: saving ? 0.65 : 1 }]}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{saving ? 'Enregistrement…' : 'Ajouter au planning'}</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Contenu semaine */}
      {view === 'week' ? (
        weekGroups.length === 0 ? (
          <Text style={[styles.empty, { color: palette.textMuted }]}>Aucune tâche cette semaine.</Text>
        ) : (
          weekGroups.map(({ date, items }) => (
            <View key={date}>
              <Text style={[styles.dayHeader, { color: palette.primary }]}>{date}</Text>
              {items.map((t) => (
                <TacheCard
                  key={t.id_tache}
                  tache={t}
                  palette={palette}
                  onOpen={() => handleOpenDetail(t)}
                  onChangeStatut={onChangeStatut}
                  onPostpone={(id) => onPostpone(id, tomorrow)}
                  onDelete={onDeleteTache}
                />
              ))}
            </View>
          ))
        )
      ) : visibleTasks.length === 0 ? (
        <Text style={[styles.empty, { color: palette.textMuted }]}>Aucune tâche dans cette vue.</Text>
      ) : (
        visibleTasks.map((t) => (
          <TacheCard
            key={t.id_tache}
            tache={t}
            palette={palette}
            onOpen={() => handleOpenDetail(t)}
            onChangeStatut={onChangeStatut}
            onPostpone={(id) => onPostpone(id, tomorrow)}
            onDelete={onDeleteTache}
          />
        ))
      )}
    </ScrollView>
  );
}

// ── Carte tâche réutilisable ───────────────────────────────────────────────────

interface TacheCardProps {
  tache: Tache;
  palette: Palette;
  onOpen: () => void;
  onChangeStatut: (id: string, statut: StatutTache) => Promise<void>;
  onPostpone: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
}

function TacheCard({ tache: t, palette, onOpen, onChangeStatut, onPostpone, onDelete }: TacheCardProps) {
  const confirmDelete = () => {
    Alert.alert(
      'Supprimer cette tâche ?',
      `« ${t.titre} » sera retirée de ton planning.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () => onDelete(t.id_tache).catch((err) =>
            Alert.alert('Suppression impossible', err instanceof Error ? err.message : 'Une erreur est survenue.')
          ),
        },
      ]
    );
  };

  return (
    <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Pressable onPress={onOpen} accessibilityRole="button" style={{ gap: 7 }}>
        <View style={styles.headerRow}>
          <Text style={[styles.taskTitle, { color: palette.text }]} numberOfLines={2}>{t.titre}</Text>
          <Text style={[styles.badge, { color: palette.primary }]}>{t.statut === 'a_faire' ? 'À faire' : t.statut === 'en_cours' ? 'En cours' : t.statut === 'terminee' ? 'Terminée' : t.statut}</Text>
        </View>
        <Text style={[styles.meta, { color: palette.textMuted }]}>
          {t.date_prevue ?? 'Sans date'}
          {t.heure_debut ? ` à ${t.heure_debut}` : ''}
          {t.duree_estimee ? ` · ${t.duree_estimee} min` : ''}
          {t.nb_reports > 0 ? ` · Reportée ${t.nb_reports} fois` : ''}
        </Text>
        <Text style={{ color: palette.primary, fontSize: 11, fontWeight: '600' }}>Voir les détails</Text>
      </Pressable>

      <View style={styles.actionsRow}>
        {t.statut === 'a_faire' ? (
          <Pressable onPress={() => onChangeStatut(t.id_tache, 'en_cours').catch((err) => Alert.alert('Tâche', err instanceof Error ? err.message : 'Erreur'))} style={[styles.smallBtn, { borderColor: palette.primary }]}>
            <Text style={{ color: palette.primary, fontSize: 12 }}>Démarrer</Text>
          </Pressable>
        ) : null}
        {t.statut !== 'terminee' ? (
          <Pressable onPress={() => onChangeStatut(t.id_tache, 'terminee').catch((err) => Alert.alert('Tâche', err instanceof Error ? err.message : 'Erreur'))} style={[styles.smallBtn, { borderColor: palette.success }]}>
            <Text style={{ color: palette.success, fontSize: 12 }}>Terminer</Text>
          </Pressable>
        ) : null}
        {t.statut !== 'terminee' ? (
          <Pressable onPress={() => onPostpone(t.id_tache)} style={[styles.smallBtn, { borderColor: palette.warning }]}>
            <Text style={{ color: palette.warning, fontSize: 12 }}>Reporter à demain</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={confirmDelete} style={[styles.smallBtn, { borderColor: palette.danger }]}>
          <Text style={{ color: palette.danger, fontSize: 12 }}>Supprimer</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 32, gap: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: 25, fontWeight: '800', letterSpacing: -0.4 },
  addBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  tabsScroll: { flexGrow: 0 },
  tabsRow: { flexDirection: 'row', gap: 8, paddingBottom: 2 },
  tabBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  card: { borderRadius: 18, padding: 16, borderWidth: 1, gap: 10 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  rowInputs: { flexDirection: 'row', gap: 8 },
  label: { fontSize: 12, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999 },
  submitBtn: { borderRadius: 13, paddingVertical: 14, alignItems: 'center', marginTop: 6 },
  empty: { fontSize: 14, textAlign: 'center', paddingVertical: 24 },
  dayHeader: { fontSize: 13, fontWeight: '700', paddingVertical: 6, paddingHorizontal: 4 },
  taskTitle: { fontSize: 15, fontWeight: '600', flex: 1 },
  badge: { fontSize: 12, fontWeight: '600' },
  meta: { fontSize: 12 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2, alignItems: 'center' },
  smallBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  detailHint: { fontSize: 11, marginLeft: 'auto' },
  warning: { color: '#d97706' },
});
