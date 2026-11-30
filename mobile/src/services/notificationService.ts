import * as Notifications from 'expo-notifications';
import type { ISODate, Preference, Tache } from '../domain/types';

const DAILY_REVIEW_ID = 'moncap-daily-review';
const TASK_OVERDUE_ID = 'moncap-overdue-alert';
const TASK_NOTIF_PREFIX = 'moncap-task-';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/** Demande la permission si nécessaire. Retourne true si accordée. */
async function ensurePermission(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  if (status === 'granted') return true;
  const { status: requested } = await Notifications.requestPermissionsAsync();
  return requested === 'granted';
}

// ─── Bilan quotidien ──────────────────────────────────────────────────────────

/**
 * Planifie ou annule la notification de bilan quotidien (§3.7, §3.13).
 */
export async function syncDailyReviewNotification(preference: Preference): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(DAILY_REVIEW_ID).catch(() => {});

  if (preference.notif_bilan_active !== 1) return;
  if (!(await ensurePermission())) return;

  const parts = preference.heure_bilan.split(':').map(Number);
  const hour = Number.isFinite(parts[0]) ? (parts[0] as number) : 20;
  const minute = Number.isFinite(parts[1]) ? (parts[1] as number) : 0;

  const body =
    preference.masquer_contenu_notif === 1
      ? 'Un rappel est disponible dans votre espace.'
      : 'Prenez 2 minutes pour faire votre bilan quotidien.';

  await Notifications.scheduleNotificationAsync({
    identifier: DAILY_REVIEW_ID,
    content: { title: 'Moncap — Bilan quotidien', body },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
    },
  });
}

// ─── Rappels de tâches ────────────────────────────────────────────────────────

/**
 * Planifie une notification de rappel pour une tâche ayant une heure définie (§3.13).
 * Annule toute notification existante pour cette tâche avant de replanifier.
 */
export async function scheduleTacheNotification(
  tache: Tache,
  preference: Preference
): Promise<void> {
  const id = `${TASK_NOTIF_PREFIX}${tache.id_tache}`;
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});

  if (preference.notif_taches_actives !== 1) return;
  if (!tache.date_prevue || !tache.heure_debut) return;
  if (tache.statut === 'terminee' || tache.statut === 'remplacee') return;
  if (!(await ensurePermission())) return;

  const [year, month, day] = tache.date_prevue.split('-').map(Number);
  const [hour, minute] = tache.heure_debut.split(':').map(Number);

  if (!year || !month || !day || hour === undefined || minute === undefined) return;

  const triggerDate = new Date(year, month - 1, day, hour, minute, 0);
  if (triggerDate <= new Date()) return; // déjà passé

  const body =
    preference.masquer_contenu_notif === 1
      ? 'Une tâche est prévue maintenant.'
      : `Tâche prévue : ${tache.titre}`;

  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: { title: 'Moncap — Rappel de tâche', body },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: triggerDate,
    },
  });
}

/** Annule la notification d'une tâche (après complétion, suppression, report). */
export async function cancelTacheNotification(tacheId: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(
    `${TASK_NOTIF_PREFIX}${tacheId}`
  ).catch(() => {});
}

/**
 * Replanifie les notifications pour un lot de tâches (appel groupé au refresh).
 * Annule d'abord toutes les notifs de tâches existantes, puis replanifie les actives.
 */
export async function syncTachesNotifications(
  taches: Tache[],
  preference: Preference
): Promise<void> {
  if (preference.notif_taches_actives !== 1) {
    // Annuler toutes les notifs de tâches si désactivées
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n) => n.identifier.startsWith(TASK_NOTIF_PREFIX))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {}))
    );
    return;
  }

  for (const tache of taches) {
    await scheduleTacheNotification(tache, preference).catch(() => {});
  }
}

// ─── Alerte tâches en retard ──────────────────────────────────────────────────

/**
 * Envoie une notification immédiate si des tâches sont en retard (§3.13).
 * Appelée une fois par jour au démarrage de l'app si `notif_alertes_actives`.
 */
export async function notifyOverdueTaches(
  overdueTaches: Tache[],
  preference: Preference
): Promise<void> {
  if (preference.notif_alertes_actives !== 1) return;
  if (overdueTaches.length === 0) return;
  if (!(await ensurePermission())) return;

  // Évite le spam : on ne déclenche qu'une fois (l'appelant gère la fréquence)
  await Notifications.cancelScheduledNotificationAsync(TASK_OVERDUE_ID).catch(() => {});

  const body =
    preference.masquer_contenu_notif === 1
      ? `${overdueTaches.length} activité(s) nécessitent votre attention.`
      : overdueTaches.length === 1
        ? `La tâche "${overdueTaches[0]!.titre}" est en retard.`
        : `${overdueTaches.length} tâches sont en retard.`;

  await Notifications.scheduleNotificationAsync({
    identifier: TASK_OVERDUE_ID,
    content: { title: 'Moncap — Tâches en retard', body },
    trigger: null, // immédiat
  });
}
