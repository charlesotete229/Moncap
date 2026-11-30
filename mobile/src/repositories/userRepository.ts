import type { DbAdapter } from '../db/adapter.ts';
import type { DisponibiliteHabituelle, Preference, UUID, Utilisateur } from '../domain/types.ts';
import { generateId, nowIso } from '../utils/id.ts';
import { enqueueSyncOperation } from './syncOutbox.ts';

export interface LocalProfile {
  utilisateur: Utilisateur;
  preference: Preference;
}

/**
 * Retourne l'utilisateur actif courant ou crée un espace local initial (parcours 8.2).
 */
export async function ensureLocalUserAndPreferences(db: DbAdapter): Promise<LocalProfile> {
  const existingUser = await db.getFirst<Utilisateur>(
    `SELECT * FROM utilisateur
     WHERE date_suppression IS NULL AND statut_compte = 'actif'
     ORDER BY date_creation ASC
     LIMIT 1`
  );

  if (existingUser) {
    const existingPref = await db.getFirst<Preference>(
      `SELECT * FROM preference WHERE id_utilisateur = ?`,
      [existingUser.id_utilisateur]
    );
    if (existingPref) {
      return { utilisateur: existingUser, preference: existingPref };
    }
  }

  return db.withTransaction(async () => {
    const now = nowIso();
    const userId = existingUser?.id_utilisateur ?? generateId();

    if (!existingUser) {
      await db.run(
        `INSERT INTO utilisateur (
          id_utilisateur, nom, prenom, email, mot_de_passe_hash, mode_compte,
          statut_compte, date_creation, date_modification, date_suppression, etat_sync
        ) VALUES (?, '', 'Moi', NULL, NULL, 'local', 'actif', ?, ?, NULL, 'en_attente_creation')`,
        [userId, now, now]
      );
      await enqueueSyncOperation(db, {
        id_utilisateur: userId,
        type_entite: 'utilisateur',
        id_entite: userId,
        type_action: 'creation',
        date_operation: now,
      });
    }

    const prefId = generateId();
    await db.run(
      `INSERT INTO preference (
        id_preference, id_utilisateur, theme, premier_jour_semaine, format_heure, heure_bilan,
        delai_verrouillage, ia_active, notif_taches_actives, notif_bilan_active, notif_alertes_actives,
        masquer_contenu_notif, date_modification, etat_sync
      ) VALUES (?, ?, 'auto', 'lundi', '24h', '20:00', 60, 1, 1, 1, 1, 0, ?, 'en_attente_creation')`,
      [prefId, userId, now]
    );
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'preference',
      id_entite: prefId,
      type_action: 'creation',
      date_operation: now,
    });

    const utilisateur = (await db.getFirst<Utilisateur>(
      `SELECT * FROM utilisateur WHERE id_utilisateur = ?`,
      [userId]
    ))!;
    const preference = (await db.getFirst<Preference>(
      `SELECT * FROM preference WHERE id_preference = ?`,
      [prefId]
    ))!;

    return { utilisateur, preference };
  });
}

export async function updateUserName(
  db: DbAdapter,
  userId: UUID,
  nom: string,
  prenom: string
): Promise<Utilisateur> {
  const now = nowIso();
  await db.withTransaction(async () => {
    await db.run(
      `UPDATE utilisateur
       SET nom = ?, prenom = ?, date_modification = ?,
           etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
       WHERE id_utilisateur = ? AND date_suppression IS NULL`,
      [nom.trim(), prenom.trim(), now, userId]
    );
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'utilisateur',
      id_entite: userId,
      type_action: 'modification',
      payload: { nom: nom.trim(), prenom: prenom.trim() },
      date_operation: now,
    });
  });

  return (await db.getFirst<Utilisateur>(
    `SELECT * FROM utilisateur WHERE id_utilisateur = ?`,
    [userId]
  ))!;
}

export type PreferencePatch = Partial<
  Pick<
    Preference,
    | 'theme'
    | 'premier_jour_semaine'
    | 'format_heure'
    | 'heure_bilan'
    | 'delai_verrouillage'
    | 'ia_active'
    | 'notif_taches_actives'
    | 'notif_bilan_active'
    | 'notif_alertes_actives'
    | 'masquer_contenu_notif'
  >
>;

export async function updatePreferences(
  db: DbAdapter,
  userId: UUID,
  patch: PreferencePatch
): Promise<Preference> {
  const current = await db.getFirst<Preference>(
    `SELECT * FROM preference WHERE id_utilisateur = ?`,
    [userId]
  );
  if (!current) {
    throw new Error('Préférences introuvables pour cet utilisateur.');
  }

  const next = { ...current, ...patch };
  const now = nowIso();

  await db.withTransaction(async () => {
    await db.run(
      `UPDATE preference
       SET theme = ?, premier_jour_semaine = ?, format_heure = ?, heure_bilan = ?,
           delai_verrouillage = ?, ia_active = ?, notif_taches_actives = ?,
           notif_bilan_active = ?, notif_alertes_actives = ?, masquer_contenu_notif = ?,
           date_modification = ?,
           etat_sync = CASE WHEN etat_sync = 'en_attente_creation' THEN 'en_attente_creation' ELSE 'en_attente_maj' END
       WHERE id_utilisateur = ?`,
      [
        next.theme,
        next.premier_jour_semaine,
        next.format_heure,
        next.heure_bilan,
        next.delai_verrouillage,
        next.ia_active,
        next.notif_taches_actives,
        next.notif_bilan_active,
        next.notif_alertes_actives,
        next.masquer_contenu_notif,
        now,
        userId,
      ]
    );
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'preference',
      id_entite: current.id_preference,
      type_action: 'modification',
      payload: patch as Record<string, unknown>,
      date_operation: now,
    });
  });

  return (await db.getFirst<Preference>(
    `SELECT * FROM preference WHERE id_utilisateur = ?`,
    [userId]
  ))!;
}

export async function listDisponibilites(
  db: DbAdapter,
  userId: UUID
): Promise<DisponibiliteHabituelle[]> {
  return db.getAll<DisponibiliteHabituelle>(
    `SELECT * FROM disponibilite_habituelle
     WHERE id_utilisateur = ? AND date_suppression IS NULL
     ORDER BY jour_semaine ASC, heure_debut ASC`,
    [userId]
  );
}

export async function addDisponibilite(
  db: DbAdapter,
  userId: UUID,
  input: { jour_semaine: number; heure_debut: string; heure_fin: string }
): Promise<DisponibiliteHabituelle> {
  if (input.heure_fin <= input.heure_debut) {
    throw new Error("L'heure de fin doit être postérieure à l'heure de début.");
  }
  const id = generateId();
  const now = nowIso();

  await db.withTransaction(async () => {
    await db.run(
      `INSERT INTO disponibilite_habituelle (
        id_disponibilite, id_utilisateur, jour_semaine, heure_debut, heure_fin,
        actif, date_modification, date_suppression, etat_sync
      ) VALUES (?, ?, ?, ?, ?, 1, ?, NULL, 'en_attente_creation')`,
      [id, userId, input.jour_semaine, input.heure_debut, input.heure_fin, now]
    );
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'disponibilite_habituelle',
      id_entite: id,
      type_action: 'creation',
      date_operation: now,
    });
  });

  return (await db.getFirst<DisponibiliteHabituelle>(
    `SELECT * FROM disponibilite_habituelle WHERE id_disponibilite = ?`,
    [id]
  ))!;
}

export async function softDeleteDisponibilite(
  db: DbAdapter,
  userId: UUID,
  disponibiliteId: UUID
): Promise<void> {
  const now = nowIso();
  await db.withTransaction(async () => {
    const res = await db.run(
      `UPDATE disponibilite_habituelle
       SET date_suppression = ?, date_modification = ?, etat_sync = 'en_attente_maj'
       WHERE id_disponibilite = ? AND id_utilisateur = ? AND date_suppression IS NULL`,
      [now, now, disponibiliteId, userId]
    );
    if (res.changes === 0) {
      throw new Error('Disponibilité introuvable.');
    }
    await enqueueSyncOperation(db, {
      id_utilisateur: userId,
      type_entite: 'disponibilite_habituelle',
      id_entite: disponibiliteId,
      type_action: 'suppression',
      date_operation: now,
    });
  });
}

export interface RemoteAccountInfo {
  id_utilisateur: UUID;
  email: string;
  nom: string;
  prenom: string;
}

/**
 * Migre un espace local initial vers un compte distant (8.2 / architecture-donnees-sync.md).
 */
export async function migrateLocalUserToRemoteAccount(
  db: DbAdapter,
  localUserId: UUID,
  remote: RemoteAccountInfo
): Promise<Utilisateur> {
  return db.withTransaction(async () => {
    const now = nowIso();
    const targetId = remote.id_utilisateur;

    if (localUserId === targetId) {
      await db.run(
        `UPDATE utilisateur
         SET email = ?, nom = ?, prenom = ?, mode_compte = 'distant',
             date_modification = ?, etat_sync = 'synchronise'
         WHERE id_utilisateur = ?`,
        [remote.email, remote.nom, remote.prenom, now, targetId]
      );
      return (await db.getFirst<Utilisateur>(
        `SELECT * FROM utilisateur WHERE id_utilisateur = ?`,
        [targetId]
      ))!;
    }

    const existingTarget = await db.getFirst<Utilisateur>(
      `SELECT * FROM utilisateur WHERE id_utilisateur = ?`,
      [targetId]
    );
    if (!existingTarget) {
      await db.run(
        `INSERT INTO utilisateur (
          id_utilisateur, nom, prenom, email, mot_de_passe_hash, mode_compte,
          statut_compte, date_creation, date_modification, date_suppression, etat_sync
        ) VALUES (?, ?, ?, ?, NULL, 'distant', 'actif', ?, ?, NULL, 'synchronise')`,
        [targetId, remote.nom, remote.prenom, remote.email, now, now]
      );
    } else {
      await db.run(
        `UPDATE utilisateur
         SET email = ?, nom = ?, prenom = ?, mode_compte = 'distant',
             date_modification = ?, etat_sync = 'synchronise'
         WHERE id_utilisateur = ?`,
        [remote.email, remote.nom, remote.prenom, now, targetId]
      );
    }

    // Réaffecter les données locales vers l'identifiant distant.
    const existingRemotePref = await db.getFirst<{ id_preference: UUID }>(
      `SELECT id_preference FROM preference WHERE id_utilisateur = ?`,
      [targetId]
    );
    if (existingRemotePref) {
      await db.run(`DELETE FROM preference WHERE id_utilisateur = ?`, [localUserId]);
    } else {
      await db.run(`UPDATE preference SET id_utilisateur = ? WHERE id_utilisateur = ?`, [
        targetId,
        localUserId,
      ]);
    }

    await db.run(`UPDATE disponibilite_habituelle SET id_utilisateur = ? WHERE id_utilisateur = ?`, [
      targetId,
      localUserId,
    ]);
    await db.run(`UPDATE objectif SET id_utilisateur = ? WHERE id_utilisateur = ?`, [
      targetId,
      localUserId,
    ]);
    await db.run(`UPDATE tache SET id_utilisateur = ? WHERE id_utilisateur = ?`, [
      targetId,
      localUserId,
    ]);
    await db.run(
      `UPDATE bilan SET id_utilisateur = ?
       WHERE id_utilisateur = ?
         AND date_bilan NOT IN (SELECT date_bilan FROM bilan WHERE id_utilisateur = ?)`,
      [targetId, localUserId, targetId]
    );
    await db.run(`DELETE FROM bilan WHERE id_utilisateur = ?`, [localUserId]);
    await db.run(`UPDATE recommandation_ia SET id_utilisateur = ? WHERE id_utilisateur = ?`, [
      targetId,
      localUserId,
    ]);
    await db.run(`UPDATE conversation_ia SET id_utilisateur = ? WHERE id_utilisateur = ?`, [
      targetId,
      localUserId,
    ]);
    await db.run(`UPDATE notification SET id_utilisateur = ? WHERE id_utilisateur = ?`, [
      targetId,
      localUserId,
    ]);
    await db.run(`UPDATE synchronisation SET id_utilisateur = ? WHERE id_utilisateur = ?`, [
      targetId,
      localUserId,
    ]);
    await db.run(`DELETE FROM utilisateur WHERE id_utilisateur = ?`, [localUserId]);

    return (await db.getFirst<Utilisateur>(
      `SELECT * FROM utilisateur WHERE id_utilisateur = ?`,
      [targetId]
    ))!;
  });
}
