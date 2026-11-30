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
import type { Objectif } from '../domain/types';
import type {
  CreateEtapeInput,
  Etape,
  Programme,
  ProgrammeWithEtapes,
} from '../repositories/programmeRepository';
import type { Palette } from '../theme/colors';

interface ProgrammeScreenProps {
  palette: Palette;
  objectif: Objectif;
  programmes: Programme[];
  activeProgramme: ProgrammeWithEtapes | null;
  onCreateProgramme: (activateImmediately: boolean) => Promise<void>;
  onActivateProgramme: (programmeId: string) => Promise<void>;
  onRefuseProgramme: (programmeId: string) => Promise<void>;
  onAddEtape: (input: Omit<CreateEtapeInput, 'id_programme'>) => Promise<void>;
  onUpdateEtapeStatut: (etapeId: string, statut: Etape['statut']) => Promise<void>;
  onDeleteEtape: (etapeId: string) => Promise<void>;
  onBack: () => void;
}

const STATUTS_ETAPE: Array<{ key: Etape['statut']; label: string }> = [
  { key: 'a_faire', label: 'À faire' },
  { key: 'en_cours', label: 'En cours' },
  { key: 'terminee', label: 'Terminée' },
  { key: 'abandonnee', label: 'Abandonnée' },
];

const STATUT_BADGE_COLOR: Record<Programme['statut'], string> = {
  actif: '#16a34a',
  proposition: '#d97706',
  archive: '#64748b',
  refuse: '#dc2626',
};

export function ProgrammeScreen({
  palette,
  objectif,
  programmes,
  activeProgramme,
  onCreateProgramme,
  onActivateProgramme,
  onRefuseProgramme,
  onAddEtape,
  onUpdateEtapeStatut,
  onDeleteEtape,
  onBack,
}: ProgrammeScreenProps) {
  const [showEtapeForm, setShowEtapeForm] = useState(false);
  const [etapeTitre, setEtapeTitre] = useState('');
  const [etapeDesc, setEtapeDesc] = useState('');
  const [etapeOrdre, setEtapeOrdre] = useState('');
  const [etapeDateDebut, setEtapeDateDebut] = useState('');
  const [etapeDateFin, setEtapeDateFin] = useState('');

  const handleAddEtape = async () => {
    const ordre = etapeOrdre.trim() ? Number(etapeOrdre.trim()) : null;
    if (!ordre || !Number.isInteger(ordre) || ordre < 1) {
      Alert.alert('Validation', "L'ordre doit être un entier positif.");
      return;
    }
    try {
      await onAddEtape({
        titre: etapeTitre,
        description: etapeDesc,
        ordre,
        date_debut_prevue: etapeDateDebut.trim() || null,
        date_fin_prevue: etapeDateFin.trim() || null,
      });
      setEtapeTitre('');
      setEtapeDesc('');
      setEtapeOrdre('');
      setEtapeDateDebut('');
      setEtapeDateFin('');
      setShowEtapeForm(false);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Erreur inconnue');
    }
  };

  const propositions = programmes.filter((p) => p.statut === 'proposition');
  const historique = programmes.filter((p) => p.statut === 'archive' || p.statut === 'refuse');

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
        <Text style={[styles.backText, { color: palette.primary }]}>← Retour aux objectifs</Text>
      </Pressable>

      <Text style={[styles.objectifTitle, { color: palette.text }]} numberOfLines={2}>
        {objectif.titre}
      </Text>
      <Text style={[styles.meta, { color: palette.textMuted }]}>
        {objectif.type_periode} • priorité {objectif.priorite} • {objectif.progression_pourcent}% avancé
      </Text>

      {/* Programme actif */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Programme actif</Text>
          <View style={styles.rowGap}>
            <Pressable
              onPress={() => onCreateProgramme(false)}
              style={[styles.smallBtn, { borderColor: palette.primary }]}
            >
              <Text style={{ color: palette.primary, fontSize: 12 }}>+ Proposition</Text>
            </Pressable>
            <Pressable
              onPress={() => onCreateProgramme(true)}
              style={[styles.smallBtn, { borderColor: palette.success }]}
            >
              <Text style={{ color: palette.success, fontSize: 12 }}>+ Activer direct</Text>
            </Pressable>
          </View>
        </View>

        {activeProgramme ? (
          <>
            <Text style={[styles.versionLabel, { color: palette.textMuted }]}>
              Version {activeProgramme.programme.numero_version} •{' '}
              {activeProgramme.programme.origine} • validé le{' '}
              {activeProgramme.programme.date_validation?.slice(0, 10) ?? '—'}
            </Text>

            {/* Étapes */}
            {activeProgramme.etapes.length === 0 ? (
              <Text style={[styles.empty, { color: palette.textMuted }]}>
                Aucune étape. Ajoutez-en une ci-dessous.
              </Text>
            ) : (
              activeProgramme.etapes.map((etape) => (
                <View
                  key={etape.id_etape}
                  style={[styles.etapeRow, { borderColor: palette.border }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.etapeTitre, { color: palette.text }]}>
                      {etape.ordre}. {etape.titre}
                    </Text>
                    {etape.description ? (
                      <Text style={[styles.etapeDesc, { color: palette.textMuted }]}>
                        {etape.description}
                      </Text>
                    ) : null}
                    {(etape.date_debut_prevue || etape.date_fin_prevue) ? (
                      <Text style={[styles.etapeDates, { color: palette.textMuted }]}>
                        {etape.date_debut_prevue ?? '?'} → {etape.date_fin_prevue ?? '?'}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.etapeActions}>
                    {STATUTS_ETAPE.filter((s) => s.key !== etape.statut).map((s) => (
                      <Pressable
                        key={s.key}
                        onPress={() => onUpdateEtapeStatut(etape.id_etape, s.key)}
                        style={[styles.tinyBtn, { borderColor: palette.border }]}
                      >
                        <Text style={{ color: palette.text, fontSize: 11 }}>{s.label}</Text>
                      </Pressable>
                    ))}
                    <Pressable
                      onPress={() => onDeleteEtape(etape.id_etape)}
                      style={[styles.tinyBtn, { borderColor: palette.danger }]}
                    >
                      <Text style={{ color: palette.danger, fontSize: 11 }}>Suppr.</Text>
                    </Pressable>
                  </View>

                  <Text
                    style={[
                      styles.statutBadge,
                      {
                        color:
                          etape.statut === 'terminee'
                            ? palette.success
                            : etape.statut === 'en_cours'
                            ? palette.primary
                            : etape.statut === 'abandonnee'
                            ? palette.danger
                            : palette.textMuted,
                      },
                    ]}
                  >
                    {etape.statut}
                  </Text>
                </View>
              ))
            )}

            {/* Formulaire nouvelle étape */}
            <Pressable
              onPress={() => setShowEtapeForm((v) => !v)}
              style={[styles.addEtapeBtn, { borderColor: palette.primary }]}
            >
              <Text style={{ color: palette.primary, fontWeight: '600', fontSize: 13 }}>
                {showEtapeForm ? 'Annuler' : '+ Ajouter une étape'}
              </Text>
            </Pressable>

            {showEtapeForm ? (
              <View style={[styles.etapeForm, { borderColor: palette.border }]}>
                <TextInput
                  value={etapeTitre}
                  onChangeText={setEtapeTitre}
                  placeholder="Titre de l'étape *"
                  placeholderTextColor={palette.textMuted}
                  style={[styles.input, { color: palette.text, borderColor: palette.border }]}
                />
                <TextInput
                  value={etapeDesc}
                  onChangeText={setEtapeDesc}
                  placeholder="Description"
                  placeholderTextColor={palette.textMuted}
                  multiline
                  style={[styles.input, { color: palette.text, borderColor: palette.border }]}
                />
                <View style={styles.rowGap}>
                  <TextInput
                    value={etapeOrdre}
                    onChangeText={setEtapeOrdre}
                    keyboardType="number-pad"
                    placeholder="Ordre *"
                    placeholderTextColor={palette.textMuted}
                    style={[
                      styles.input,
                      { flex: 1, color: palette.text, borderColor: palette.border },
                    ]}
                  />
                  <TextInput
                    value={etapeDateDebut}
                    onChangeText={setEtapeDateDebut}
                    placeholder="Début (YYYY-MM-DD)"
                    placeholderTextColor={palette.textMuted}
                    style={[
                      styles.input,
                      { flex: 2, color: palette.text, borderColor: palette.border },
                    ]}
                  />
                </View>
                <TextInput
                  value={etapeDateFin}
                  onChangeText={setEtapeDateFin}
                  placeholder="Fin (YYYY-MM-DD)"
                  placeholderTextColor={palette.textMuted}
                  style={[styles.input, { color: palette.text, borderColor: palette.border }]}
                />
                <Pressable
                  onPress={handleAddEtape}
                  style={[styles.submitBtn, { backgroundColor: palette.primary }]}
                >
                  <Text style={{ color: palette.primaryText, fontWeight: '700' }}>
                    Enregistrer l'étape
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </>
        ) : (
          <Text style={[styles.empty, { color: palette.textMuted }]}>
            Aucun programme actif. Créez-en un ci-dessus.
          </Text>
        )}
      </View>

      {/* Propositions en attente */}
      {propositions.length > 0 ? (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            Propositions ({propositions.length})
          </Text>
          {propositions.map((p) => (
            <View key={p.id_programme} style={[styles.propRow, { borderColor: palette.border }]}>
              <Text style={[styles.versionLabel, { color: palette.textMuted }]}>
                Version {p.numero_version} • {p.origine} • créé le {p.date_creation.slice(0, 10)}
              </Text>
              <View style={styles.rowGap}>
                <Pressable
                  onPress={() => onActivateProgramme(p.id_programme)}
                  style={[styles.smallBtn, { borderColor: palette.success }]}
                >
                  <Text style={{ color: palette.success, fontSize: 12 }}>Activer</Text>
                </Pressable>
                <Pressable
                  onPress={() => onRefuseProgramme(p.id_programme)}
                  style={[styles.smallBtn, { borderColor: palette.danger }]}
                >
                  <Text style={{ color: palette.danger, fontSize: 12 }}>Refuser</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {/* Historique */}
      {historique.length > 0 ? (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Historique</Text>
          {historique.map((p) => (
            <View key={p.id_programme} style={[styles.propRow, { borderColor: palette.border }]}>
              <Text style={[styles.versionLabel, { color: palette.textMuted }]}>
                v{p.numero_version} • {p.origine} •{' '}
                <Text style={{ color: STATUT_BADGE_COLOR[p.statut] ?? palette.textMuted }}>
                  {p.statut}
                </Text>
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 32, gap: 16 },
  backRow: { flexDirection: 'row', alignItems: 'center' },
  backText: { fontSize: 14, fontWeight: '600' },
  objectifTitle: { fontSize: 20, fontWeight: '700' },
  meta: { fontSize: 12 },
  card: { borderRadius: 18, padding: 16, borderWidth: 1, gap: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '800' },
  versionLabel: { fontSize: 12 },
  empty: { fontSize: 13 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  smallBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  tinyBtn: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  etapeRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 6,
  },
  etapeTitre: { fontSize: 14, fontWeight: '600' },
  etapeDesc: { fontSize: 12 },
  etapeDates: { fontSize: 11 },
  etapeActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  statutBadge: { fontSize: 11, fontWeight: '600', alignSelf: 'flex-start' },
  addEtapeBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    marginTop: 4,
  },
  etapeForm: { borderTopWidth: 1, paddingTop: 10, gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  submitBtn: { borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  propRow: { borderTopWidth: 1, paddingTop: 8, gap: 6 },
});
