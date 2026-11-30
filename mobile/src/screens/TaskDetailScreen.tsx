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

interface TaskDetailScreenProps {
  palette: Palette;
  tache: Tache;
  historique: HistoriqueTache[];
  objectifs: Objectif[];
  onUpdate: (patch: UpdateTacheInput) => Promise<void>;
  onChangeStatut: (statut: StatutTache, commentaire?: string) => Promise<void>;
  onPostpone: (date: string, heure?: string | null) => Promise<void>;
  onDelete: () => Promise<void>;
  onBack: () => void;
}

const STATUTS: Array<{ key: StatutTache; label: string }> = [
  { key: 'a_faire', label: 'À faire' },
  { key: 'en_cours', label: 'En cours' },
  { key: 'terminee', label: 'Terminée' },
  { key: 'partiellement_realisee', label: 'Partielle' },
  { key: 'non_realisee', label: 'Non réalisée' },
];

const PRIORITES: Priorite[] = ['basse', 'moyenne', 'haute', 'critique'];

const STATUT_COLOR: Record<StatutTache, string> = {
  a_faire: '#64748b',
  en_cours: '#2563eb',
  terminee: '#16a34a',
  partiellement_realisee: '#d97706',
  non_realisee: '#dc2626',
  remplacee: '#94a3b8',
};

function formatDate(iso: string): string {
  return iso.slice(0, 10);
}

export function TaskDetailScreen({
  palette,
  tache,
  historique,
  objectifs,
  onUpdate,
  onChangeStatut,
  onPostpone,
  onDelete,
  onBack,
}: TaskDetailScreenProps) {
  const [editing, setEditing] = useState(false);
  const [titre, setTitre] = useState(tache.titre);
  const [description, setDescription] = useState(tache.description);
  const [datePrevue, setDatePrevue] = useState(tache.date_prevue ?? '');
  const [heureDebut, setHeureDebut] = useState(tache.heure_debut ?? '');
  const [duree, setDuree] = useState(tache.duree_estimee?.toString() ?? '');
  const [priorite, setPriorite] = useState<Priorite>(tache.priorite);
  const [reportDate, setReportDate] = useState('');
  const [showReportForm, setShowReportForm] = useState(false);

  const objectifTitre = objectifs.find((o) => o.id_objectif === tache.id_objectif)?.titre;

  const handleSave = async () => {
    try {
      await onUpdate({
        titre,
        description,
        date_prevue: datePrevue.trim() || null,
        heure_debut: heureDebut.trim() || null,
        duree_estimee: duree.trim() ? Number(duree.trim()) : null,
        priorite,
      });
      setEditing(false);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Erreur inconnue');
    }
  };

  const handleReport = async () => {
    if (!reportDate.trim()) {
      Alert.alert('Validation', 'Saisissez une date de report (YYYY-MM-DD).');
      return;
    }
    try {
      await onPostpone(reportDate.trim(), heureDebut.trim() || null);
      setShowReportForm(false);
      setReportDate('');
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Erreur inconnue');
    }
  };

  const handleDelete = () => {
    Alert.alert('Supprimer', 'Confirmer la suppression de cette tâche ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: onDelete },
    ]);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      {/* En-tête */}
      <Pressable onPress={onBack} style={styles.backRow}>
        <Text style={[styles.backText, { color: palette.primary }]}>← Retour au planning</Text>
      </Pressable>

      {/* Carte principale */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.rowBetween}>
          <Text
            style={[
              styles.statutBadge,
              { color: STATUT_COLOR[tache.statut] ?? palette.textMuted },
            ]}
          >
            {tache.statut.replace(/_/g, ' ')}
          </Text>
          <Pressable onPress={() => setEditing((v) => !v)}>
            <Text style={{ color: palette.primary, fontWeight: '600', fontSize: 13 }}>
              {editing ? 'Annuler' : 'Modifier'}
            </Text>
          </Pressable>
        </View>

        {editing ? (
          <>
            <TextInput
              value={titre}
              onChangeText={setTitre}
              style={[styles.input, { color: palette.text, borderColor: palette.border }]}
              placeholder="Titre *"
              placeholderTextColor={palette.textMuted}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              multiline
              style={[styles.input, { color: palette.text, borderColor: palette.border, minHeight: 60 }]}
              placeholder="Description"
              placeholderTextColor={palette.textMuted}
            />
            <View style={styles.rowGap}>
              <TextInput
                value={datePrevue}
                onChangeText={setDatePrevue}
                style={[styles.input, { flex: 1, color: palette.text, borderColor: palette.border }]}
                placeholder="Date (YYYY-MM-DD)"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                value={heureDebut}
                onChangeText={setHeureDebut}
                style={[styles.input, { flex: 1, color: palette.text, borderColor: palette.border }]}
                placeholder="Heure (HH:MM)"
                placeholderTextColor={palette.textMuted}
              />
            </View>
            <TextInput
              value={duree}
              onChangeText={setDuree}
              keyboardType="number-pad"
              style={[styles.input, { color: palette.text, borderColor: palette.border }]}
              placeholder="Durée (min)"
              placeholderTextColor={palette.textMuted}
            />
            <View style={styles.chipRow}>
              {PRIORITES.map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setPriorite(p)}
                  style={[
                    styles.chip,
                    { backgroundColor: priorite === p ? palette.primary : palette.surfaceAlt },
                  ]}
                >
                  <Text style={{ color: priorite === p ? palette.primaryText : palette.text, fontSize: 12 }}>
                    {p}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={handleSave}
              style={[styles.btn, { backgroundColor: palette.success }]}
            >
              <Text style={{ color: '#fff', fontWeight: '700' }}>Enregistrer</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={[styles.titre, { color: palette.text }]}>{tache.titre}</Text>
            {tache.description ? (
              <Text style={[styles.desc, { color: palette.textMuted }]}>{tache.description}</Text>
            ) : null}
            <View style={styles.metaGrid}>
              {tache.date_prevue ? (
                <Text style={[styles.metaItem, { color: palette.textMuted }]}>
                  📅 {tache.date_prevue}{tache.heure_debut ? ` à ${tache.heure_debut}` : ''}
                </Text>
              ) : null}
              {tache.duree_estimee ? (
                <Text style={[styles.metaItem, { color: palette.textMuted }]}>
                  ⏱ {tache.duree_estimee} min
                </Text>
              ) : null}
              <Text style={[styles.metaItem, { color: palette.textMuted }]}>
                🎯 Priorité {tache.priorite}
              </Text>
              {tache.nb_reports > 0 ? (
                <Text style={[styles.metaItem, { color: palette.warning }]}>
                  ↩ Reportée {tache.nb_reports}×
                </Text>
              ) : null}
              {objectifTitre ? (
                <Text style={[styles.metaItem, { color: palette.textMuted }]}>
                  🏁 {objectifTitre}
                </Text>
              ) : null}
              <Text style={[styles.metaItem, { color: palette.textMuted }]}>
                🔖 Origine : {tache.origine}
              </Text>
            </View>
          </>
        )}
      </View>

      {/* Actions rapides sur le statut */}
      {!editing && tache.statut !== 'remplacee' ? (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Changer le statut</Text>
          <View style={styles.chipRow}>
            {STATUTS.filter((s) => s.key !== tache.statut).map((s) => (
              <Pressable
                key={s.key}
                onPress={() => onChangeStatut(s.key)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: palette.surfaceAlt,
                    borderColor: STATUT_COLOR[s.key] ?? palette.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <Text style={{ color: STATUT_COLOR[s.key] ?? palette.text, fontSize: 12, fontWeight: '600' }}>
                  {s.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Report avec date libre */}
          <Pressable
            onPress={() => setShowReportForm((v) => !v)}
            style={[styles.outlineBtn, { borderColor: palette.warning }]}
          >
            <Text style={{ color: palette.warning, fontWeight: '600' }}>
              {showReportForm ? 'Annuler le report' : '↩ Reporter à une autre date'}
            </Text>
          </Pressable>
          {showReportForm ? (
            <View style={styles.rowGap}>
              <TextInput
                value={reportDate}
                onChangeText={setReportDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={palette.textMuted}
                style={[styles.input, { flex: 1, color: palette.text, borderColor: palette.border }]}
              />
              <Pressable
                onPress={handleReport}
                style={[styles.btn, { backgroundColor: palette.warning, paddingHorizontal: 16 }]}
              >
                <Text style={{ color: '#fff', fontWeight: '600' }}>OK</Text>
              </Pressable>
            </View>
          ) : null}

          <Pressable
            onPress={handleDelete}
            style={[styles.outlineBtn, { borderColor: palette.danger }]}
          >
            <Text style={{ color: palette.danger, fontWeight: '600' }}>Supprimer la tâche</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Historique */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>
          Historique ({historique.length})
        </Text>
        {historique.length === 0 ? (
          <Text style={[styles.empty, { color: palette.textMuted }]}>Aucun événement enregistré.</Text>
        ) : (
          historique.map((h) => (
            <View key={h.id_historique} style={[styles.histRow, { borderColor: palette.border }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.histType, { color: palette.primary }]}>
                  {h.type_evenement.replace(/_/g, ' ')}
                </Text>
                <Text style={[styles.histDate, { color: palette.textMuted }]}>
                  {formatDate(h.date_modification)}
                </Text>
              </View>
              {h.ancien_statut && h.nouveau_statut ? (
                <Text style={[styles.histDetail, { color: palette.textMuted }]}>
                  {h.ancien_statut} → {h.nouveau_statut}
                </Text>
              ) : null}
              {h.ancienne_date_prevue && h.nouvelle_date_prevue ? (
                <Text style={[styles.histDetail, { color: palette.textMuted }]}>
                  {h.ancienne_date_prevue} → {h.nouvelle_date_prevue}
                </Text>
              ) : null}
              {h.commentaire ? (
                <Text style={[styles.histComment, { color: palette.textMuted }]}>{h.commentaire}</Text>
              ) : null}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 32, gap: 16 },
  backRow: { flexDirection: 'row', alignItems: 'center' },
  backText: { fontSize: 14, fontWeight: '600' },
  card: { borderRadius: 18, padding: 16, borderWidth: 1, gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  statutBadge: { fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },
  titre: { fontSize: 20, fontWeight: '700' },
  desc: { fontSize: 14, lineHeight: 20 },
  metaGrid: { gap: 4 },
  metaItem: { fontSize: 13 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  btn: { borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  outlineBtn: { borderWidth: 1, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  empty: { fontSize: 13 },
  histRow: { borderTopWidth: 1, paddingTop: 8, gap: 3 },
  histType: { fontSize: 13, fontWeight: '600' },
  histDate: { fontSize: 11 },
  histDetail: { fontSize: 12 },
  histComment: { fontSize: 12, fontStyle: 'italic' },
  warning: { color: '#d97706' },
});
