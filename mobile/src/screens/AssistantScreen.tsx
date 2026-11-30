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
import type { RecommandationIA, StatutRecommandation } from '../repositories/recommandationRepository';
import type {
  AiChatReply,
  AiProgrammePropositionResponse,
  AiReajustementProposal,
} from '../services/aiService';
import type { Palette } from '../theme/colors';

interface ChatBubble {
  id: string;
  role: 'utilisateur' | 'assistant';
  text: string;
  meta?: string;
}

interface AssistantScreenProps {
  palette: Palette;
  iaActive: boolean;
  isConnected: boolean;
  activeObjectives: Objectif[];
  recommendations: RecommandationIA[];
  onEnableIa: () => Promise<void>;
  onOpenSettings: () => void;
  onSendChat: (message: string, conversationId: string | null) => Promise<AiChatReply>;
  onGenerateProposition: (input: {
    idObjectif: string | null;
    descriptionObjectif: string;
    niveau: string;
    disponibiliteHebdoHeures: number | undefined;
    contraintes: string;
  }) => Promise<AiProgrammePropositionResponse>;
  onSavePropositionToObjective: (
    objectifId: string,
    proposition: AiProgrammePropositionResponse
  ) => Promise<void>;
  onAnalyzeRecommendations: () => Promise<void>;
  onDecideRecommendation: (
    idRecommandation: string,
    statut: Exclude<StatutRecommandation, 'en_attente'>
  ) => Promise<void>;
  onProposeReajustement: (objectifId: string) => Promise<AiReajustementProposal>;
  onApplyReajustement: (proposal: AiReajustementProposal) => Promise<void>;
}

export function AssistantScreen({
  palette,
  iaActive,
  isConnected,
  activeObjectives,
  recommendations,
  onEnableIa,
  onOpenSettings,
  onSendChat,
  onGenerateProposition,
  onSavePropositionToObjective,
  onAnalyzeRecommendations,
  onDecideRecommendation,
  onProposeReajustement,
  onApplyReajustement,
}: AssistantScreenProps) {
  const [mode, setMode] = useState<'chat' | 'generate' | 'insights'>('chat');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);

  const [selectedObjectifId, setSelectedObjectifId] = useState<string | null>(
    activeObjectives[0]?.id_objectif ?? null
  );
  const [descriptionObj, setDescriptionObj] = useState('');
  const [niveau, setNiveau] = useState('intermédiaire');
  const [heuresSemaine, setHeuresSemaine] = useState('4');
  const [contraintes, setContraintes] = useState('');
  const [proposition, setProposition] = useState<AiProgrammePropositionResponse | null>(null);
  const [reajustementProposal, setReajustementProposal] =
    useState<AiReajustementProposal | null>(null);

  if (!iaActive) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]}>
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.title, { color: palette.text }]}>Assistant désactivé</Text>
          <Text style={[styles.meta, { color: palette.textMuted }]}>
            Active l’assistant pour recevoir des idées, des conseils et des propositions de planning.
          </Text>
          <Pressable
            onPress={onEnableIa}
            style={[styles.btn, { backgroundColor: palette.primary }]}
          >
            <Text style={{ color: palette.primaryText, fontWeight: '700' }}>
              Activer l'assistance IA
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const handleSend = async (customText?: string) => {
    const text = (customText ?? question).trim();
    if (!text || busy) return;
    setBusy(true);
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'utilisateur', text }]);
    if (!customText) setQuestion('');

    try {
      const reply = await onSendChat(text, conversationId);
      setConversationId(reply.id_conversation);
      setMessages((prev) => [
        ...prev,
        {
          id: reply.id_message,
          role: 'assistant',
          text: reply.reponse,
          meta:
            reply.donnees_utilisees.length > 0
              ? `Appuyé sur : ${reply.donnees_utilisees.join(', ')}`
              : undefined,
        },
      ]);
    } catch (err) {
      Alert.alert('Assistant IA', err instanceof Error ? err.message : 'Erreur réseau');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    if (!descriptionObj.trim()) {
      Alert.alert('Validation', "Décrivez l'objectif à structurer.");
      return;
    }
    const parsedHours = heuresSemaine.trim() ? Number(heuresSemaine.trim()) : undefined;
    if (parsedHours !== undefined && (!Number.isFinite(parsedHours) || parsedHours <= 0)) {
      Alert.alert('Validation', 'Indiquez un nombre d’heures positif.');
      return;
    }

    setBusy(true);
    try {
      const res = await onGenerateProposition({
        idObjectif: selectedObjectifId,
        descriptionObjectif: descriptionObj,
        niveau,
        disponibiliteHebdoHeures: parsedHours,
        contraintes,
      });
      setProposition(res);
    } catch (err) {
      Alert.alert('Génération IA', err instanceof Error ? err.message : 'Erreur réseau');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProposition = async () => {
    if (!proposition || !selectedObjectifId) {
      Alert.alert('Objectif requis', 'Sélectionnez un objectif actif pour rattacher cette proposition.');
      return;
    }
    try {
      await onSavePropositionToObjective(selectedObjectifId, proposition);
      setProposition(null);
      setDescriptionObj('');
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Erreur inconnue');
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
      <Text style={[styles.title, { color: palette.text }]}>Assistant</Text>
      {!isConnected ? (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14 }}>Connexion au compte Moncap</Text>
          <Text style={[styles.meta, { color: palette.textMuted }]}>
            Tu peux consulter cette page sans compte. Pour envoyer des questions à l’assistant en ligne et synchroniser ses conseils, connecte ton compte Moncap.
          </Text>
          <Pressable onPress={onOpenSettings} style={[styles.btn, { backgroundColor: palette.surfaceAlt }]}>
            <Text style={{ color: palette.text, fontWeight: '700' }}>Configurer mon compte</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.chipRow}>
        <Pressable
          onPress={() => setMode('chat')}
          style={[
            styles.chip,
            { backgroundColor: mode === 'chat' ? palette.primary : palette.surface },
          ]}
        >
          <Text style={{ color: mode === 'chat' ? palette.primaryText : palette.text }}>
            Discuter
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setMode('generate')}
          style={[
            styles.chip,
            { backgroundColor: mode === 'generate' ? palette.primary : palette.surface },
          ]}
        >
          <Text style={{ color: mode === 'generate' ? palette.primaryText : palette.text }}>
            Générer
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setMode('insights')}
          style={[
            styles.chip,
            { backgroundColor: mode === 'insights' ? palette.primary : palette.surface },
          ]}
        >
          <Text style={{ color: mode === 'insights' ? palette.primaryText : palette.text }}>
            Conseils & Réajust.
          </Text>
        </Pressable>
      </View>

      {mode === 'insights' ? (
        <View style={{ gap: 12 }}>
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ color: palette.text, fontWeight: '700', fontSize: 16 }}>
              Conseils personnalisés
            </Text>
            <Pressable
              disabled={busy || !isConnected}
              onPress={async () => {
                setBusy(true);
                try {
                  await onAnalyzeRecommendations();
                } catch (err) {
                  Alert.alert('Analyse IA', err instanceof Error ? err.message : 'Erreur réseau');
                } finally {
                  setBusy(false);
                }
              }}
              style={[styles.btn, { backgroundColor: palette.primary }]}
            >
              <Text style={{ color: palette.primaryText, fontWeight: '700' }}>
                {busy ? 'Analyse...' : 'Analyser mes bilans & retards'}
              </Text>
            </Pressable>

            {recommendations.map((rec) => {
              let limites: string | null = null;
              try {
                const parsed = JSON.parse(rec.contexte_analyse) as { limites_donnees?: string | null };
                limites = parsed.limites_donnees ?? null;
              } catch {
                limites = null;
              }
              return (
                <View key={rec.id_recommandation} style={[styles.propBox, { borderColor: palette.border }]}>
                  <Text style={{ color: palette.text, fontSize: 13 }}>{rec.contenu}</Text>
                  {limites ? (
                    <Text style={{ color: palette.warning, fontSize: 11 }}>{limites}</Text>
                  ) : null}
                  <Text style={{ color: palette.textMuted, fontSize: 11 }}>
                    Statut : {rec.statut_recommandation}
                  </Text>
                  {rec.statut_recommandation === 'en_attente' ? (
                    <View style={styles.chipRow}>
                      {(['acceptee', 'ignoree', 'refusee'] as const).map((st) => (
                        <Pressable
                          key={st}
                          onPress={() => onDecideRecommendation(rec.id_recommandation, st)} disabled={!isConnected}
                          style={[styles.chip, { backgroundColor: palette.surfaceAlt }]}
                        >
                          <Text style={{ color: palette.text, fontSize: 12 }}>{st}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>

          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ color: palette.text, fontWeight: '700', fontSize: 16 }}>
              Adapter mon planning
            </Text>
            <Text style={[styles.meta, { color: palette.textMuted }]}>
              Obtiens une proposition de planning révisé. Rien ne change tant que tu ne valides pas.
            </Text>
            <Pressable
              disabled={busy || !isConnected || !selectedObjectifId}
              onPress={async () => {
                if (!selectedObjectifId) return;
                setBusy(true);
                try {
                  const res = await onProposeReajustement(selectedObjectifId);
                  setReajustementProposal(res);
                } catch (err) {
                  Alert.alert('Réajustement', err instanceof Error ? err.message : 'Erreur');
                } finally {
                  setBusy(false);
                }
              }}
              style={[styles.btn, { backgroundColor: palette.primary }]}
            >
              <Text style={{ color: palette.primaryText, fontWeight: '700' }}>
                Proposer un réajustement
              </Text>
            </Pressable>

            {reajustementProposal ? (
              <View style={[styles.propBox, { borderColor: palette.border }]}>
                <Text style={{ color: palette.text, fontWeight: '700' }}>
                  {reajustementProposal.resume}
                </Text>
                {reajustementProposal.nouvelles_taches.map((nt, idx) => (
                  <Text key={`${nt.titre}-${idx}`} style={{ color: palette.textMuted, fontSize: 12 }}>
                    • {nt.date_prevue} : {nt.titre} ({nt.duree_estimee} min)
                  </Text>
                ))}
                <View style={styles.rowInputs}>
                  <Pressable
                    disabled={!isConnected || busy}
                    onPress={async () => {
                      await onApplyReajustement(reajustementProposal);
                      setReajustementProposal(null);
                    }}
                    style={[styles.btn, { flex: 1, backgroundColor: palette.success }]}
                  >
                    <Text style={{ color: '#ffffff', fontWeight: '700' }}>Valider et appliquer</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setReajustementProposal(null)}
                    style={[styles.btn, { flex: 1, backgroundColor: palette.surfaceAlt }]}
                  >
                    <Text style={{ color: palette.text, fontWeight: '600' }}>Refuser</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      {mode === 'chat' ? (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.meta, { color: palette.textMuted }]}>
            Posez une question sur vos priorités, votre charge ou vos reports.
          </Text>

          <View style={styles.chipRow}>
            {[
              'Quelles sont mes priorités ?',
              'Comment réduire mes reports ?',
            ].map((prompt) => (
              <Pressable
                key={prompt}
                onPress={() => handleSend(prompt)}
                style={[styles.chip, { backgroundColor: palette.surfaceAlt }]}
              >
                <Text style={{ color: palette.text, fontSize: 12 }}>{prompt}</Text>
              </Pressable>
            ))}
          </View>

          {messages.map((m) => (
            <View
              key={m.id}
              style={[
                styles.bubble,
                {
                  backgroundColor:
                    m.role === 'utilisateur' ? palette.primary : palette.surfaceAlt,
                  alignSelf: m.role === 'utilisateur' ? 'flex-end' : 'flex-start',
                },
              ]}
            >
              <Text
                style={{
                  color: m.role === 'utilisateur' ? palette.primaryText : palette.text,
                  fontSize: 14,
                }}
              >
                {m.text}
              </Text>
              {m.meta ? (
                <Text style={{ color: palette.textMuted, fontSize: 11, marginTop: 4 }}>
                  {m.meta}
                </Text>
              ) : null}
            </View>
          ))}

          <View style={styles.rowInputs}>
            <TextInput
              value={question}
              onChangeText={setQuestion}
              placeholder={isConnected ? "Écris ta question…" : "Connecte ton compte pour discuter"}
              placeholderTextColor={palette.textMuted}
              editable={isConnected}
              style={[styles.input, { flex: 1, color: palette.text, borderColor: palette.border, opacity: isConnected ? 1 : 0.6 }]}
            />
            <Pressable
              disabled={busy || !isConnected}
              onPress={() => handleSend()}
              style={[styles.btn, { backgroundColor: palette.primary, paddingHorizontal: 16 }]}
            >
              <Text style={{ color: palette.primaryText, fontWeight: '700' }}>
                {busy ? '...' : 'Envoyer'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : mode === 'generate' ? (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.meta, { color: palette.textMuted }]}>
            Le programme généré reste une proposition : rien n’est activé
            sans votre validation.
          </Text>

          {activeObjectives.length > 0 ? (
            <View style={styles.chipRow}>
              {activeObjectives.map((o) => (
                <Pressable
                  key={o.id_objectif}
                  onPress={() => setSelectedObjectifId(o.id_objectif)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor:
                        selectedObjectifId === o.id_objectif ? palette.primary : palette.surfaceAlt,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color:
                        selectedObjectifId === o.id_objectif ? palette.primaryText : palette.text,
                      fontSize: 12,
                    }}
                  >
                    {o.titre}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <TextInput
            value={descriptionObj}
            onChangeText={setDescriptionObj}
            multiline
            placeholder="Décrivez votre objectif et le résultat attendu..."
            placeholderTextColor={palette.textMuted}
            style={[styles.input, { color: palette.text, borderColor: palette.border, minHeight: 72 }]}
          />

          <View style={styles.rowInputs}>
            <TextInput
              value={niveau}
              onChangeText={setNiveau}
              placeholder="Niveau"
              placeholderTextColor={palette.textMuted}
              style={[styles.input, { flex: 1, color: palette.text, borderColor: palette.border }]}
            />
            <TextInput
              value={heuresSemaine}
              onChangeText={setHeuresSemaine}
              keyboardType="numeric"
              placeholder="h / semaine"
              placeholderTextColor={palette.textMuted}
              style={[styles.input, { flex: 1, color: palette.text, borderColor: palette.border }]}
            />
          </View>

          <TextInput
            value={contraintes}
            onChangeText={setContraintes}
            placeholder="Contraintes (jours libres, matériel...)"
            placeholderTextColor={palette.textMuted}
            style={[styles.input, { color: palette.text, borderColor: palette.border }]}
          />

          <Pressable
            disabled={busy || !isConnected}
            onPress={handleGenerate}
            style={[styles.btn, { backgroundColor: palette.primary }]}
          >
            <Text style={{ color: palette.primaryText, fontWeight: '700' }}>
              {busy ? 'Génération...' : 'Générer une proposition'}
            </Text>
          </Pressable>

          {proposition ? (
            <View style={[styles.propBox, { borderColor: palette.border }]}>
              <Text style={{ color: palette.text, fontWeight: '700' }}>{proposition.resume}</Text>
              {proposition.needs_clarification ? (
                proposition.questions.map((q) => (
                  <Text key={q} style={{ color: palette.warning, fontSize: 13 }}>
                    • {q}
                  </Text>
                ))
              ) : (
                <>
                  {proposition.etapes.map((e) => (
                    <Text key={e.ordre} style={{ color: palette.textMuted, fontSize: 13 }}>
                      {e.ordre}. {e.titre} — {e.description}
                    </Text>
                  ))}
                  {selectedObjectifId ? (
                    <Pressable
                      onPress={handleSaveProposition}
                      style={[styles.btn, { backgroundColor: palette.success, marginTop: 6 }]}
                    >
                      <Text style={{ color: '#ffffff', fontWeight: '700' }}>
                        Enregistrer comme proposition et réviser
                      </Text>
                    </Pressable>
                  ) : null}
                </>
              )}
            </View>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', padding: 20 },
  content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 32, gap: 16 },
  title: { fontSize: 25, fontWeight: '800', letterSpacing: -0.4 },
  meta: { fontSize: 13, lineHeight: 19 },
  card: { borderRadius: 18, padding: 16, borderWidth: 1, gap: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  bubble: { borderRadius: 12, padding: 10, maxWidth: '88%' },
  rowInputs: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  btn: { borderRadius: 13, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' },
  propBox: { borderTopWidth: 1, paddingTop: 10, gap: 6 },
});
