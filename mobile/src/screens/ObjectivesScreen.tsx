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
import type { Objectif, Priorite, StatutObjectif, TypePeriode } from '../domain/types';
import type { ObjectifStats } from '../repositories/objectifRepository';
import type { Palette } from '../theme/colors';

interface ObjectivesScreenProps {
  palette: Palette;
  objectifs: Objectif[];
  onCreateObjectif: (input: {
    titre: string;
    description: string;
    type_periode: TypePeriode;
    priorite: Priorite;
    resultat_attendu: string;
  }) => Promise<void>;
  onUpdateStatus: (id: string, statut: StatutObjectif) => Promise<void>;
  onUpdateProgression: (id: string, progression: number) => Promise<void>;
  onDeleteObjectif: (id: string) => Promise<void>;
  onOpenProgramme: (objectifId: string) => Promise<void>;
  onLoadStats: (objectifId: string) => Promise<ObjectifStats>;
}

const PERIODES: TypePeriode[] = ['quotidien', 'hebdomadaire', 'mensuel', 'annuel'];
const PRIORITES: Priorite[] = ['basse', 'moyenne', 'haute', 'critique'];

export function ObjectivesScreen({
  palette,
  objectifs,
  onCreateObjectif,
  onUpdateStatus,
  onUpdateProgression,
  onDeleteObjectif,
  onOpenProgramme,
  onLoadStats,
}: ObjectivesScreenProps) {
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [titre, setTitre] = useState('');
  const [description, setDescription] = useState('');
  const [resultatAttendu, setResultatAttendu] = useState('');
  const [periode, setPeriode] = useState<TypePeriode>('mensuel');
  const [priorite, setPriorite] = useState<Priorite>('moyenne');
  const [filterStatut, setFilterStatut] = useState<StatutObjectif | 'tous'>('tous');
  // Stats par objectif chargées à la demande
  const [statsMap, setStatsMap] = useState<Record<string, ObjectifStats>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const handleToggleStats = async (objectifId: string) => {
    if (expandedId === objectifId) {
      setExpandedId(null);
      return;
    }
    if (!statsMap[objectifId]) {
      try {
        const s = await onLoadStats(objectifId);
        setStatsMap((prev) => ({ ...prev, [objectifId]: s }));
      } catch {
        // silencieux si pas de données
      }
    }
    setExpandedId(objectifId);
  };

  const handleSubmit = async () => {
    const cleanTitle = titre.trim();
    if (!cleanTitle) {
      Alert.alert('Nouvel objectif', 'Donne un titre à ton objectif avant de l’enregistrer.');
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      await onCreateObjectif({
        titre: cleanTitle,
        description: description.trim(),
        type_periode: periode,
        priorite,
        resultat_attendu: resultatAttendu.trim(),
      });
      setTitre('');
      setDescription('');
      setResultatAttendu('');
      setShowForm(false);
      Alert.alert('Objectif enregistré', 'Ton objectif a bien été ajouté.');
    } catch (err) {
      Alert.alert('Enregistrement impossible', err instanceof Error ? err.message : 'Une erreur est survenue.');
    } finally {
      setSaving(false);
    }
  };

  const filtered =
    filterStatut === 'tous' ? objectifs : objectifs.filter((o) => o.statut === filterStatut);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: palette.text }]}>Mes objectifs</Text>
        <Pressable
          onPress={() => setShowForm((v) => !v)}
          style={[styles.addBtn, { backgroundColor: palette.primary }]}
        >
          <Text style={{ color: palette.primaryText, fontWeight: '600' }}>
            {showForm ? 'Fermer' : '+ Nouvel objectif'}
          </Text>
        </Pressable>
      </View>

      {showForm ? (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <TextInput
            value={titre}
            onChangeText={setTitre}
            placeholder="Titre de l'objectif *"
            placeholderTextColor={palette.textMuted}
            style={[styles.input, { color: palette.text, borderColor: palette.border }]}
          />
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Description"
            placeholderTextColor={palette.textMuted}
            multiline
            style={[styles.input, { color: palette.text, borderColor: palette.border }]}
          />
          <TextInput
            value={resultatAttendu}
            onChangeText={setResultatAttendu}
            placeholder="Résultat attendu"
            placeholderTextColor={palette.textMuted}
            style={[styles.input, { color: palette.text, borderColor: palette.border }]}
          />

          <Text style={[styles.label, { color: palette.textMuted }]}>Période</Text>
          <View style={styles.chipRow}>
            {PERIODES.map((p) => (
              <Pressable
                key={p}
                onPress={() => setPeriode(p)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: periode === p ? palette.primary : palette.surfaceAlt,
                  },
                ]}
              >
                <Text style={{ color: periode === p ? palette.primaryText : palette.text, fontSize: 12 }}>
                  {p === 'quotidien' ? 'Chaque jour' : p === 'hebdomadaire' ? 'Chaque semaine' : p === 'mensuel' ? 'Chaque mois' : 'Chaque année'}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={[styles.label, { color: palette.textMuted }]}>Priorité</Text>
          <View style={styles.chipRow}>
            {PRIORITES.map((pr) => (
              <Pressable
                key={pr}
                onPress={() => setPriorite(pr)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: priorite === pr ? palette.primary : palette.surfaceAlt,
                  },
                ]}
              >
                <Text style={{ color: priorite === pr ? palette.primaryText : palette.text, fontSize: 12 }}>
                  {pr === 'basse' ? 'Basse' : pr === 'moyenne' ? 'Normale' : pr === 'haute' ? 'Haute' : 'Prioritaire'}
                </Text>
              </Pressable>
            ))}
          </View>

          <Pressable
            onPress={handleSubmit}
            disabled={saving}
            style={[styles.submitBtn, { backgroundColor: palette.success, opacity: saving ? 0.65 : 1 }]}
          >
            <Text style={{ color: '#ffffff', fontWeight: '700' }}>{saving ? 'Enregistrement…' : 'Enregistrer l’objectif'}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.chipRow}>
        {(['tous', 'actif', 'suspendu', 'termine', 'abandonne'] as const).map((st) => (
          <Pressable
            key={st}
            onPress={() => setFilterStatut(st)}
            style={[
              styles.chip,
              { backgroundColor: filterStatut === st ? palette.primary : palette.surface },
            ]}
          >
            <Text style={{ color: filterStatut === st ? palette.primaryText : palette.text, fontSize: 12 }}>
              {st}
            </Text>
          </Pressable>
        ))}
      </View>

      {filtered.map((obj) => (
        <View
          key={obj.id_objectif}
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <View style={styles.headerRow}>
            <Text style={[styles.objTitle, { color: palette.text }]}>{obj.titre}</Text>
            <Text style={[styles.badge, { color: palette.primary }]}>{obj.statut}</Text>
          </View>
          {obj.description ? (
            <Text style={[styles.desc, { color: palette.textMuted }]}>{obj.description}</Text>
          ) : null}
          <Text style={[styles.meta, { color: palette.textMuted }]}>
            {obj.type_periode} • priorité {obj.priorite} • progression {obj.progression_pourcent}%
          </Text>

          {/* Barre de progression */}
          <View style={[styles.progressBar, { backgroundColor: palette.surfaceAlt }]}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, obj.progression_pourcent)}%` as `${number}%`,
                  backgroundColor:
                    obj.progression_pourcent >= 75
                      ? palette.success
                      : obj.progression_pourcent >= 40
                      ? palette.warning
                      : palette.primary,
                },
              ]}
            />
          </View>

          {/* Stats à la demande */}
          <Pressable onPress={() => handleToggleStats(obj.id_objectif)}>
            <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>
              {expandedId === obj.id_objectif ? '▲ Masquer les stats' : '▼ Voir les stats'}
            </Text>
          </Pressable>

          {expandedId === obj.id_objectif && statsMap[obj.id_objectif] ? (
            <View style={[styles.statsBox, { borderColor: palette.border }]}>
              {(() => {
                const s = statsMap[obj.id_objectif]!;
                return (
                  <>
                    <View style={styles.statsRow}>
                      <StatChip label="Total" value={s.totalTaches} color={palette.text} />
                      <StatChip label="Terminées" value={s.terminees} color={palette.success} />
                      <StatChip label="En cours" value={s.enCours} color={palette.primary} />
                      <StatChip label="À faire" value={s.aFaire} color={palette.textMuted} />
                    </View>
                    <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 4 }}>
                      Taux pondéré (bilans) :{' '}
                      <Text style={{ fontWeight: '700', color: palette.text }}>
                        {s.tauxRealisationPondere != null ? `${s.tauxRealisationPondere}%` : '—'}
                      </Text>
                      {'  •  '}Taux de report :{' '}
                      <Text style={{ fontWeight: '700', color: palette.text }}>
                        {s.tauxReport != null ? `${s.tauxReport}%` : '—'}
                      </Text>
                    </Text>
                  </>
                );
              })()}
            </View>
          ) : null}

          <View style={styles.actionsRow}>
            <Pressable
              onPress={() => onOpenProgramme(obj.id_objectif)}
              style={[styles.smallBtn, { borderColor: palette.primary }]}
            >
              <Text style={{ color: palette.primary, fontSize: 12 }}>Programme</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                onUpdateProgression(obj.id_objectif, Math.min(100, obj.progression_pourcent + 25))
              }
              style={[styles.smallBtn, { borderColor: palette.border }]}
            >
              <Text style={{ color: palette.text, fontSize: 12 }}>+25%</Text>
            </Pressable>
            {obj.statut !== 'termine' ? (
              <Pressable
                onPress={() => onUpdateStatus(obj.id_objectif, 'termine')}
                style={[styles.smallBtn, { borderColor: palette.success }]}
              >
                <Text style={{ color: palette.success, fontSize: 12 }}>Terminer</Text>
              </Pressable>
            ) : null}
            {obj.statut === 'actif' ? (
              <Pressable
                onPress={() => onUpdateStatus(obj.id_objectif, 'suspendu')}
                style={[styles.smallBtn, { borderColor: palette.warning }]}
              >
                <Text style={{ color: palette.warning, fontSize: 12 }}>Suspendre</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => Alert.alert(
                'Supprimer cet objectif ?',
                `« ${obj.titre} » sera retiré de ta liste.`,
                [
                  { text: 'Annuler', style: 'cancel' },
                  { text: 'Supprimer', style: 'destructive', onPress: () => onDeleteObjectif(obj.id_objectif).catch((err) => Alert.alert('Suppression impossible', err instanceof Error ? err.message : 'Une erreur est survenue.')) },
                ]
              )}
              style={[styles.smallBtn, { borderColor: palette.danger }]}
            >
              <Text style={{ color: palette.danger, fontSize: 12 }}>Supprimer</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 32, gap: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: 25, fontWeight: '800', letterSpacing: -0.4 },
  addBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  card: { borderRadius: 18, padding: 16, borderWidth: 1, gap: 10 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  label: { fontSize: 12, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999 },
  submitBtn: { borderRadius: 13, paddingVertical: 14, alignItems: 'center', marginTop: 6 },
  objTitle: { fontSize: 16, fontWeight: '700', flex: 1 },
  badge: { fontSize: 12, fontWeight: '600' },
  desc: { fontSize: 13 },
  meta: { fontSize: 12 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  smallBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  progressBar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3 },
  statsBox: { borderTopWidth: 1, paddingTop: 8, gap: 4 },
  statsRow: { flexDirection: 'row', gap: 8 },
  statChip: { flex: 1, alignItems: 'center', borderRadius: 8, paddingVertical: 6 },
});

function StatChip({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={[styles.statChip, { backgroundColor: `${color}18` }]}>
      <Text style={{ color, fontSize: 16, fontWeight: '700' }}>{value}</Text>
      <Text style={{ color, fontSize: 10 }}>{label}</Text>
    </View>
  );
}
