import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ProductivityStats } from '../domain/productivity';
import type { Objectif, Tache, Utilisateur } from '../domain/types';
import type { Palette } from '../theme/colors';

interface HomeScreenProps {
  palette: Palette;
  user: Utilisateur;
  today: string;
  todayTasks: Tache[];
  overdueTasks: Tache[];
  activeObjectives: Objectif[];
  stats: ProductivityStats | null;
  onNavigateTab: (tab: 'objectives' | 'planning' | 'reviews') => void;
}

function formatDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function taskStatusLabel(status: string) {
  const labels: Record<string, string> = {
    terminee: 'Terminée',
    en_cours: 'En cours',
    a_faire: 'À faire',
    reportee: 'Reportée',
    annulee: 'Annulée',
  };
  return labels[status] ?? status.replace(/_/g, ' ');
}

export function HomeScreen({
  palette,
  user,
  today,
  todayTasks,
  overdueTasks,
  activeObjectives,
  stats,
  onNavigateTab,
}: HomeScreenProps) {
  const completedToday = todayTasks.filter((task) => task.statut === 'terminee').length;
  const completion = todayTasks.length > 0
    ? Math.round((completedToday / todayTasks.length) * 100)
    : 0;
  const productivity = stats?.tauxRealisationPondere;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topLine}>
        <View>
          <Text style={[styles.brand, { color: palette.primary }]}>MONCAP</Text>
          <Text style={[styles.greeting, { color: palette.text }]}>
            Bonjour {user.prenom?.trim() || 'à vous'} 👋
          </Text>
          <Text style={[styles.dateLabel, { color: palette.textMuted }]}>
            {formatDate(today)}
          </Text>
        </View>
        <View style={[styles.avatar, { backgroundColor: palette.surfaceAlt }]}>
          <Text style={[styles.avatarText, { color: palette.primary }]}>
            {(user.prenom?.trim()?.[0] || 'M').toUpperCase()}
          </Text>
        </View>
      </View>

      <View style={[styles.hero, { backgroundColor: palette.primary }]}>
        <View style={styles.heroTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroEyebrow}>VOTRE JOURNÉE</Text>
            <Text style={styles.heroTitle}>Chaque pas compte.</Text>
            <Text style={styles.heroSubtitle}>
              {todayTasks.length === 0
                ? 'Définissez une première tâche pour commencer.'
                : `${completedToday} tâche(s) terminée(s) sur ${todayTasks.length}.`}
            </Text>
          </View>
          <View style={styles.heroCircle}>
            <Text style={styles.heroPercent}>{completion}%</Text>
          </View>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressValue, { width: `${completion}%` }]} />
        </View>
        <Text style={styles.heroFoot}>
          {todayTasks.length === 0 ? 'Prêt à organiser votre journée ?' : 'Continuez à avancer à votre rythme.'}
        </Text>
        <Pressable
          onPress={() => onNavigateTab('planning')}
          style={({ pressed }) => [styles.heroButton, pressed && styles.pressed]}
        >
          <Text style={[styles.heroButtonText, { color: palette.primary }]}>Voir mon planning  ›</Text>
        </Pressable>
      </View>

      <View style={styles.sectionHeading}>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>En un coup d’œil</Text>
        <Text style={[styles.sectionHint, { color: palette.textMuted }]}>Vos indicateurs</Text>
      </View>
      <View style={styles.metricsRow}>
        <View style={[styles.metricCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={[styles.metricIcon, { backgroundColor: palette.surfaceAlt }]}>
            <Text style={{ color: palette.primary, fontSize: 17 }}>✓</Text>
          </View>
          <Text style={[styles.metricValue, { color: palette.text }]}>{completedToday}/{todayTasks.length}</Text>
          <Text style={[styles.metricLabel, { color: palette.textMuted }]}>Tâches faites</Text>
        </View>
        <View style={[styles.metricCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={[styles.metricIcon, { backgroundColor: '#FFF2E8' }]}>
            <Text style={{ color: '#D97736', fontSize: 17 }}>!</Text>
          </View>
          <Text style={[styles.metricValue, { color: overdueTasks.length ? palette.danger : palette.text }]}>
            {overdueTasks.length}
          </Text>
          <Text style={[styles.metricLabel, { color: palette.textMuted }]}>En retard</Text>
        </View>
        <View style={[styles.metricCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={[styles.metricIcon, { backgroundColor: '#E8F7F1' }]}>
            <Text style={{ color: palette.success, fontSize: 17 }}>↗</Text>
          </View>
          <Text style={[styles.metricValue, { color: palette.text }]}>
            {productivity !== null && productivity !== undefined ? `${productivity}%` : '—'}
          </Text>
          <Text style={[styles.metricLabel, { color: palette.textMuted }]}>Productivité 30 j</Text>
        </View>
      </View>

      <View style={styles.sectionHeading}>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>Priorités du jour</Text>
        <Pressable onPress={() => onNavigateTab('planning')}>
          <Text style={[styles.sectionLink, { color: palette.primary }]}>Tout voir ›</Text>
        </Pressable>
      </View>
      <View style={[styles.sectionCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        {todayTasks.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={{ fontSize: 25 }}>☀</Text>
            <Text style={[styles.emptyTitle, { color: palette.text }]}>Une journée à construire</Text>
            <Text style={[styles.emptyText, { color: palette.textMuted }]}>
              Aucune tâche prévue aujourd’hui. Ajoutez-en depuis votre planning.
            </Text>
          </View>
        ) : (
          todayTasks.slice(0, 4).map((task, index) => (
            <View
              key={task.id_tache}
              style={[
                styles.taskRow,
                { borderBottomColor: palette.border },
                index === Math.min(todayTasks.length, 4) - 1 && styles.lastRow,
              ]}
            >
              <View style={[styles.taskDot, { backgroundColor: task.statut === 'terminee' ? palette.success : palette.primary }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.taskTitle, { color: palette.text }]} numberOfLines={1}>{task.titre}</Text>
                <Text style={[styles.taskMeta, { color: palette.textMuted }]}>{taskStatusLabel(task.statut)}</Text>
              </View>
              <Text style={[styles.taskArrow, { color: palette.textMuted }]}>›</Text>
            </View>
          ))
        )}
      </View>

      <View style={styles.sectionHeading}>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>Objectifs actifs</Text>
        <Pressable onPress={() => onNavigateTab('objectives')}>
          <Text style={[styles.sectionLink, { color: palette.primary }]}>Gérer ›</Text>
        </Pressable>
      </View>
      <View style={[styles.sectionCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        {activeObjectives.length === 0 ? (
          <Text style={[styles.emptyText, { color: palette.textMuted }]}>
            Aucun objectif actif pour le moment. Créez-en un pour donner une direction à vos efforts.
          </Text>
        ) : (
          activeObjectives.slice(0, 3).map((objective) => {
            const progress = Math.max(0, Math.min(100, objective.progression_pourcent || 0));
            return (
              <View key={objective.id_objectif} style={styles.objectiveItem}>
                <View style={styles.objectiveTop}>
                  <Text style={[styles.taskTitle, { color: palette.text, flex: 1 }]} numberOfLines={1}>
                    {objective.titre}
                  </Text>
                  <Text style={[styles.progressLabel, { color: palette.primary }]}>{progress}%</Text>
                </View>
                <View style={[styles.objectiveTrack, { backgroundColor: palette.surfaceAlt }]}>
                  <View style={[styles.objectiveProgress, { width: `${progress}%`, backgroundColor: palette.primary }]} />
                </View>
                <Text style={[styles.taskMeta, { color: palette.textMuted }]}>
                  {String(objective.type_periode).replace(/_/g, ' ')}
                </Text>
              </View>
            );
          })
        )}
      </View>

      <Pressable
        onPress={() => onNavigateTab('reviews')}
        style={({ pressed }) => [styles.reviewButton, { backgroundColor: palette.surface, borderColor: palette.border }, pressed && styles.pressed]}
      >
        <View style={[styles.reviewIcon, { backgroundColor: palette.surfaceAlt }]}>
          <Text style={{ color: palette.primary, fontSize: 19 }}>✦</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.reviewTitle, { color: palette.text }]}>Faire le bilan quotidien</Text>
          <Text style={[styles.taskMeta, { color: palette.textMuted }]}>Prenez un instant pour faire le point</Text>
        </View>
        <Text style={{ color: palette.primary, fontSize: 22 }}>›</Text>
      </Pressable>
      <Text style={[styles.footerNote, { color: palette.textMuted }]}>
        Mode {user.mode_compte === 'local' ? 'local · disponible hors ligne' : 'synchronisé'}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingTop: 22, paddingBottom: 30, gap: 17 },
  topLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { fontSize: 11, fontWeight: '800', letterSpacing: 2.4, marginBottom: 5 },
  greeting: { fontSize: 25, fontWeight: '800', letterSpacing: -0.5 },
  dateLabel: { fontSize: 13, marginTop: 5, textTransform: 'capitalize' },
  avatar: { width: 48, height: 48, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 19, fontWeight: '800' },
  hero: { borderRadius: 24, padding: 19, gap: 13 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroEyebrow: { color: '#E0E5FF', fontSize: 10, fontWeight: '800', letterSpacing: 1.6 },
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', marginTop: 5 },
  heroSubtitle: { color: '#E7EAFF', fontSize: 12, marginTop: 5, lineHeight: 18 },
  heroCircle: { width: 66, height: 66, borderRadius: 33, borderWidth: 2, borderColor: '#FFFFFF80', alignItems: 'center', justifyContent: 'center' },
  heroPercent: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  progressTrack: { height: 7, backgroundColor: '#FFFFFF45', borderRadius: 99, overflow: 'hidden' },
  progressValue: { height: 7, backgroundColor: '#FFFFFF', borderRadius: 99 },
  heroFoot: { color: '#E7EAFF', fontSize: 11 },
  heroButton: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  heroButtonText: { fontSize: 12, fontWeight: '800' },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  sectionHint: { fontSize: 11 },
  sectionLink: { fontSize: 12, fontWeight: '700' },
  metricsRow: { flexDirection: 'row', gap: 9 },
  metricCard: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 17, padding: 11, gap: 5 },
  metricIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  metricValue: { fontSize: 19, fontWeight: '800', marginTop: 3 },
  metricLabel: { fontSize: 10, lineHeight: 14 },
  sectionCard: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 15, paddingVertical: 7 },
  emptyState: { alignItems: 'center', paddingVertical: 18, gap: 7 },
  emptyTitle: { fontSize: 14, fontWeight: '700' },
  emptyText: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13, borderBottomWidth: 1 },
  lastRow: { borderBottomWidth: 0 },
  taskDot: { width: 8, height: 8, borderRadius: 4 },
  taskTitle: { fontSize: 13, fontWeight: '700' },
  taskMeta: { fontSize: 11, marginTop: 3 },
  taskArrow: { fontSize: 21, paddingHorizontal: 3 },
  objectiveItem: { paddingVertical: 12, gap: 7 },
  objectiveTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressLabel: { fontSize: 12, fontWeight: '800' },
  objectiveTrack: { height: 6, borderRadius: 99, overflow: 'hidden' },
  objectiveProgress: { height: 6, borderRadius: 99 },
  reviewButton: { borderWidth: 1, borderRadius: 17, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  reviewIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  reviewTitle: { fontSize: 13, fontWeight: '800' },
  footerNote: { fontSize: 10, textAlign: 'center', marginTop: -5 },
  pressed: { opacity: 0.78, transform: [{ scale: 0.99 }] },
});
