import React, { useEffect, useState, useCallback, useRef } from 'react';
import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import { supabase } from './services/supabaseClient';
import { applyCalculatorKey, evaluateExpression } from './calculator/mathEngine';
import { buildDifficultyProfile, buildDifficultyProfileForLevel } from './game/difficulty';
import type { CombatScene } from './game/CombatScene';
import { signOutUser, updatePassword } from './services/authService';
import {
  fetchUserProfile,
  loadLocalSettings,
  mergeSettings,
  recordBattleOnServer,
  saveLocalSettings,
  setPresenceStatus,
  startSoloBattle,
} from './services/profileService';
import { fetchFriendships } from './services/friendsService';
import { fetchActiveNotifications } from './services/notificationService';
import {
  cancelLobbyInvite,
  claimLeadershipAfterGrace,
  completeCoopBattle,
  createLobby,
  getCurrentLobby,
  heartbeatLobby,
  inviteFriendToLobby,
  leaveLobby,
  markCoopSessionActive,
  releaseLobbyCalcTurn,
  reportCoopPlayerState,
  reportLeaderDisconnect,
  respondLobbyInvite,
  startCoopBattle,
  submitLobbyCalcInput,
} from './services/lobbyService';
import { subscribeGlobalPresence } from './services/presenceService';
import { soundEngine } from './audio/soundEngine';
import { IntroSequence } from './components/IntroSequence';
import { AuthScreen } from './components/AuthScreen';
import { TopBar } from './components/TopBar';
import { CalculatorController } from './components/CalculatorDevice';
import { BattleStage } from './components/BattleStage';
import { ProfileModal } from './components/ProfileModal';
import { AvatarCropModal } from './components/AvatarCropModal';
import { FriendsModal } from './components/FriendsModal';
import { NotificationsModal } from './components/NotificationsModal';
import { LobbyPanel } from './components/LobbyPanel';
import { InviteFriendsModal } from './components/InviteFriendsModal';
import { SettingsModal } from './components/SettingsModal';
import { CreditsBadge } from './components/CreditsBadge';
import type {
  AppPhase,
  BattleConfig,
  BattleResult,
  CoopHeartSnapshot,
  FriendshipEntry,
  GameNotification,
  GameSessionRecord,
  GameSettings,
  LevelLockedNotice,
  LobbySnapshot,
  PublicPlayerProfile,
  SharedCalcState,
  UserProfile,
} from './types/game';

const TACTICAL_TIPS = [
  'Supera tu nivel máximo desbloqueado en combate para abrir el siguiente nivel hasta 1000.',
  'Cada operador (+, -, ×, ÷) altera el estilo de ataque de LA MANO DEL RESULTADO.',
  'Los puntos son individuales según cuánto sobrevivas; ganar en equipo otorga bonificación si todos viven.',
  'Las operaciones más bajas siguen disponibles en todo momento para repetir niveles ya desbloqueados.',
];

export const App: React.FC = () => {
  const [phase, setPhase] = useState<AppPhase>('intro');
  const [introReturnPhase, setIntroReturnPhase] = useState<'auth' | 'calculator' | null>(null);

  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<GameSettings>(() => loadLocalSettings());

  // Password recovery modal if arriving from email link
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [recoveryStatus, setRecoveryStatus] = useState<string | null>(null);

  // Active battle state
  const [battleConfig, setBattleConfig] = useState<BattleConfig | null>(null);
  const [rawExpr, setRawExpr] = useState<string>('');
  const [outcome, setOutcome] = useState<BattleResult | null>(null);

  // Modals & Social state
  const [profileModalTab, setProfileModalTab] = useState<'profile' | 'stats' | null>(null);
  const [avatarEditorOpen, setAvatarEditorOpen] = useState(false);
  const [friendsModalOpen, setFriendsModalOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [viewingMemberProfile, setViewingMemberProfile] = useState<PublicPlayerProfile | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [friendships, setFriendships] = useState<FriendshipEntry[]>([]);
  const [notifications, setNotifications] = useState<GameNotification[]>([]);
  const [lobby, setLobby] = useState<LobbySnapshot | null>(null);
  const [lobbyOnlineIds, setLobbyOnlineIds] = useState<Set<string>>(new Set());
  const [lobbyPresenceReady, setLobbyPresenceReady] = useState(false);
  const [sharedCalc, setSharedCalc] = useState<SharedCalcState>({
    seq: 0,
    expression: '',
    resultPreview: null,
    editorId: null,
    editorUsername: null,
    lockExpiresAt: null,
    lastKey: null,
  });
  const [sharedCalcError, setSharedCalcError] = useState<string | null>(null);
  const [lockedNotice, setLockedNotice] = useState<LevelLockedNotice | null>(null);
  const [sharedActiveKey, setSharedActiveKey] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const lobbyChannelRef = useRef<RealtimeChannel | null>(null);
  const sharedCalcRef = useRef<SharedCalcState>(sharedCalc);
  sharedCalcRef.current = sharedCalc;
  const calcQueueRef = useRef<string[]>([]);
  const calcWorkerRunningRef = useRef(false);
  const lastCalcLobbyIdRef = useRef<string | null>(null);
  const [activeCoopSession, setActiveCoopSession] = useState<GameSessionRecord | null>(null);
  const activeCoopSessionRef = useRef<GameSessionRecord | null>(null);
  activeCoopSessionRef.current = activeCoopSession;
  const battleSceneRef = useRef<CombatScene | null>(null);
  const phaseRef = useRef<AppPhase>(phase);
  phaseRef.current = phase;
  const profileRef = useRef<UserProfile | null>(profile);
  profileRef.current = profile;
  const startedCoopIdsRef = useRef<Set<string>>(new Set());
  const coopOutcomeSentRef = useRef<Set<string>>(new Set());
  const heartSeqRef = useRef<number>(0);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [tipIndex, setTipIndex] = useState(0);

  const showNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Apply settings to audio & CSS variables
  useEffect(() => {
    soundEngine.applySettings(settings.audio);
    saveLocalSettings(settings);
    document.documentElement.style.setProperty('--fx-intensity', String(settings.visual.effectIntensity));
    document.documentElement.style.setProperty('--ui-scale', String(settings.visual.uiScale));
  }, [settings]);

  // Hydrate Supabase session & profile
  const loadProfileForSession = useCallback(async (activeSession: Session | null) => {
    if (!activeSession?.user) {
      setProfile(null);
      return;
    }
    const fetched = await fetchUserProfile(activeSession.user.id);
    if (fetched) {
      setProfile(fetched);
      if (fetched.settings && Object.keys(fetched.settings).length > 0) {
        setSettings(mergeSettings(fetched.settings));
      }
    } else {
      // Graceful fallback while trigger finishes
      setProfile({
        id: activeSession.user.id,
        username:
          (activeSession.user.user_metadata?.username as string | undefined) ?? 'Calculista',
        created_at: activeSession.user.created_at,
        avatar_url: null,
        avatar_path: null,
        level: 1,
        xp: 0,
        total_battles: 0,
        wins: 0,
        losses: 0,
        best_difficulty: 0,
        max_level_reached: 1,
        max_level_cleared: 0,
        personal_record: 0,
        current_streak: 0,
        best_streak: 0,
        total_score: 0,
        is_online: true,
        settings: {},
      });
    }
    void setPresenceStatus(true);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let mounted = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      await loadProfileForSession(data.session);
      if (mounted) setAuthReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryOpen(true);
      }
      if (nextSession?.user) {
        void loadProfileForSession(nextSession);
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfileForSession]);

  // Mark presence offline when tab closes
  useEffect(() => {
    if (!session?.user) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void setPresenceStatus(true);
      }
    };
    const onPageHide = () => {
      void setPresenceStatus(false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [session?.user]);

  const refreshFriendships = useCallback(async () => {
    if (!session?.user) {
      setFriendships([]);
      return;
    }
    const rows = await fetchFriendships();
    setFriendships(rows);
  }, [session?.user]);

  const refreshNotifications = useCallback(async () => {
    if (!session?.user) {
      setNotifications([]);
      return;
    }
    const rows = await fetchActiveNotifications();
    setNotifications(rows);
  }, [session?.user]);

  const refreshLobby = useCallback(async () => {
    if (!session?.user) {
      setLobby(null);
      return;
    }
    const snapshot = await getCurrentLobby();
    setLobby(snapshot);
  }, [session?.user]);

  // Synchronize authoritative calculator state whenever lobby room row updates or room switches
  useEffect(() => {
    if (!lobby) {
      lastCalcLobbyIdRef.current = null;
      setSharedCalc({
        seq: 0,
        expression: '',
        resultPreview: null,
        editorId: null,
        editorUsername: null,
        lockExpiresAt: null,
        lastKey: null,
      });
      setSharedCalcError(null);
      setLockedNotice(null);
      return;
    }

    const r = lobby.room;
    const editorName =
      lobby.members.find((m) => m.user_id === r.calc_editor_id)?.player.username ?? null;
    const switchedRoom = lastCalcLobbyIdRef.current !== r.id;
    lastCalcLobbyIdRef.current = r.id;

    setSharedCalc((prev) => {
      if (!switchedRoom && r.calc_seq < prev.seq) return prev;
      return {
        seq: r.calc_seq,
        expression: r.calc_expression,
        resultPreview: r.calc_result_preview,
        editorId: r.calc_editor_id,
        editorUsername: editorName,
        lockExpiresAt: r.calc_lock_expires_at,
        lastKey: r.calc_last_key,
      };
    });
  }, [lobby]);

  const buildCoopBattleConfig = useCallback(
    (sess: GameSessionRecord, userId: string, streak: number): BattleConfig => {
      const diff = buildDifficultyProfileForLevel(sess.difficulty_level, sess.operator, streak);
      return {
        expression: sess.expression,
        formattedResult: sess.formatted_result,
        resultValue: sess.result_value,
        operator: sess.operator,
        difficulty: {
          ...diff,
          durationMs: sess.duration_ms,
        },
        maxHp: sess.participants?.[0]?.max_hp ?? 20,
        streakAtStart: streak,
        seed: sess.seed,
        coopSessionId: sess.id,
        startAtMs: new Date(sess.start_at).getTime(),
        participants: sess.participants,
        localUserId: userId,
      };
    },
    []
  );

  const applyFinalCoopSessionState = useCallback((sess: GameSessionRecord) => {
    setActiveCoopSession(sess);
    const localUid = profileRef.current?.id;
    const localP = sess.participants.find((p) => p.user_id === localUid);
    const localReward = localP?.reward_points ?? sess.reward_points;
    const localSurv = localP?.survival_ms ?? sess.duration_ms;
    const newlyUnlocked = sess.status === 'won' ? (localP?.level_unlocked ?? null) : null;

    if (phaseRef.current === 'combat' || phaseRef.current === 'fracturing') {
      if (battleSceneRef.current) {
        battleSceneRef.current.forceTeamOutcome(
          sess.status === 'won',
          localReward,
          sess.all_survived,
          sess.bonus_points,
          {
            survivalMs: localSurv,
            newlyUnlockedLevel: newlyUnlocked,
            coopParticipants: sess.participants,
          }
        );
      } else {
        const diff = buildDifficultyProfile(
          sess.result_value,
          sess.operator,
          profileRef.current?.current_streak ?? 0
        );
        setOutcome({
          won: sess.status === 'won',
          expression: sess.expression,
          formattedResult: sess.formatted_result,
          resultValue: sess.result_value,
          operator: sess.operator,
          difficultyLevel: sess.difficulty_level,
          rankTitle: diff.rankTitle,
          survivalMs: localSurv,
          hpRemaining: localP?.hp ?? 0,
          maxHp: localP?.max_hp ?? 20,
          attacksDodged: localP?.attacks_dodged ?? 0,
          rewardPoints: localReward,
          allSurvived: sess.all_survived,
          bonusPoints: sess.bonus_points,
          newlyUnlockedLevel: newlyUnlocked,
          unlockedLevelBefore: localP?.unlocked_level_before,
          unlockedLevelAfter: localP?.unlocked_level_after,
          coopParticipants: sess.participants,
        });
        setPhase('outcome');
      }
    } else if (phaseRef.current === 'outcome') {
      setOutcome((prev) =>
        prev
          ? {
              ...prev,
              won: sess.status === 'won',
              survivalMs: localSurv,
              hpRemaining: localP?.hp ?? prev.hpRemaining,
              rewardPoints: localReward,
              allSurvived: sess.all_survived,
              bonusPoints: sess.bonus_points,
              newlyUnlockedLevel: newlyUnlocked ?? prev.newlyUnlockedLevel,
              unlockedLevelBefore: localP?.unlocked_level_before ?? prev.unlockedLevelBefore,
              unlockedLevelAfter: localP?.unlocked_level_after ?? prev.unlockedLevelAfter,
              coopParticipants: sess.participants,
            }
          : prev
      );
    }

    if (profileRef.current?.id) {
      void fetchUserProfile(profileRef.current.id).then((fresh) => {
        if (fresh) setProfile(fresh);
      });
    }
  }, []);

  const syncIncomingCoopSession = useCallback(
    (sess: GameSessionRecord) => {
      if (!sess) return;

      if (sess.status === 'won' || sess.status === 'lost') {
        applyFinalCoopSessionState(sess);
        return;
      }

      if (sess.status !== 'fracturing' && sess.status !== 'active') return;
      setActiveCoopSession(sess);

      const currentProfile = profileRef.current;
      if (!currentProfile) return;

      if (startedCoopIdsRef.current.has(sess.id)) {
        battleSceneRef.current?.syncCoopParticipants(sess.participants);
        return;
      }

      const currentPhase = phaseRef.current;
      if (currentPhase !== 'calculator' && currentPhase !== 'intro') return;

      startedCoopIdsRef.current.add(sess.id);
      const nextConfig = buildCoopBattleConfig(
        sess,
        currentProfile.id,
        currentProfile.current_streak
      );
      setBattleConfig(nextConfig);
      setRawExpr(sess.expression);
      setOutcome(null);

      const startAtMs = new Date(sess.start_at).getTime();
      const shouldSkipFracture =
        sess.status === 'active' ||
        currentPhase === 'intro' ||
        Date.now() >= startAtMs - 250;

      if (shouldSkipFracture) {
        soundEngine.unlock();
        soundEngine.setMusic('combat', nextConfig.difficulty.level);
        setPhase('combat');
        if (sess.status === 'fracturing') {
          void markCoopSessionActive(sess.id);
        }
      } else {
        setPhase('fracturing');
      }
    },
    [applyFinalCoopSessionState, buildCoopBattleConfig]
  );

  // Synchronize active co-op battle from lobby snapshot (e.g. page reload / reconnection recovery)
  useEffect(() => {
    const activeSess = lobby?.active_session;
    if (!activeSess || !profile) return;
    if (phase === 'intro' && introReturnPhase) return;
    syncIncomingCoopSession(activeSess);
  }, [lobby?.active_session, profile, phase, introReturnPhase, syncIncomingCoopSession]);

  // Real-time global presence + friendships + notifications + membership changes
  useEffect(() => {
    if (!supabase || !session?.user || !profile?.username) {
      setFriendships([]);
      setNotifications([]);
      setLobby(null);
      return;
    }

    void refreshFriendships();
    void refreshNotifications();
    void refreshLobby();
    const unsubPresence = subscribeGlobalPresence(
      session.user.id,
      profile.username,
      setOnlineUserIds
    );

    const friendsChannel = supabase
      .channel(`friends-sync:${session.user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friendships' },
        () => {
          void refreshFriendships();
          void refreshNotifications();
        }
      )
      .subscribe();

    const notificationsChannel = supabase
      .channel(`notifications-sync:${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${session.user.id}`,
        },
        () => {
          void refreshNotifications();
        }
      )
      .subscribe();

    const userLobbyChannel = supabase
      .channel(`user-lobby-sync:${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'lobby_members',
          filter: `user_id=eq.${session.user.id}`,
        },
        () => {
          void refreshLobby();
        }
      )
      .subscribe();

    return () => {
      unsubPresence();
      void supabase?.removeChannel(friendsChannel);
      void supabase?.removeChannel(notificationsChannel);
      void supabase?.removeChannel(userLobbyChannel);
    };
  }, [session?.user, profile?.username, refreshFriendships, refreshNotifications, refreshLobby]);

  // Private active lobby channel: Presence + Broadcast + DB changes + Heartbeat
  const activeLobbyId = lobby?.room.id ?? null;
  useEffect(() => {
    if (!supabase || !session?.user || !activeLobbyId) {
      lobbyChannelRef.current = null;
      setLobbyOnlineIds(new Set());
      setLobbyPresenceReady(false);
      return;
    }

    setLobbyPresenceReady(false);
    const channel = supabase.channel(`lobby:${activeLobbyId}`, {
      config: { presence: { key: session.user.id }, broadcast: { self: false } },
    });
    lobbyChannelRef.current = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setLobbyOnlineIds(new Set(Object.keys(state)));
        setLobbyPresenceReady(true);
      })
      .on('broadcast', { event: 'calc_state' }, ({ payload }) => {
        const incoming = payload as SharedCalcState | undefined;
        if (!incoming || typeof incoming.seq !== 'number') return;
        setSharedCalcError(null);
        setSharedCalc((prev) => (incoming.seq > prev.seq ? incoming : prev));
        if (incoming.lastKey) {
          setSharedActiveKey(incoming.lastKey);
          window.setTimeout(() => {
            setSharedActiveKey((cur) => (cur === incoming.lastKey ? null : cur));
          }, 110);
        }
      })
      .on('broadcast', { event: 'session_started' }, ({ payload }) => {
        const sess = (payload as { session?: GameSessionRecord } | undefined)?.session;
        if (sess) {
          syncIncomingCoopSession(sess);
        }
      })
      .on('broadcast', { event: 'session_outcome' }, ({ payload }) => {
        const sess = (payload as { session?: GameSessionRecord } | undefined)?.session;
        if (sess && activeCoopSessionRef.current?.id === sess.id) {
          applyFinalCoopSessionState(sess);
        }
      })
      .on('broadcast', { event: 'heart_pos' }, ({ payload }) => {
        const snap = payload as CoopHeartSnapshot | undefined;
        if (!snap || snap.userId === session.user.id) return;
        const curSess = activeCoopSessionRef.current;
        if (!curSess || curSess.id !== snap.sessionId) return;

        battleSceneRef.current?.applyRemoteHeartPosition(
          snap.userId,
          snap.x,
          snap.y,
          snap.hp,
          snap.alive
        );

        const targetP = curSess.participants.find((p) => p.user_id === snap.userId);
        if (targetP && (targetP.hp !== snap.hp || targetP.alive !== snap.alive)) {
          setActiveCoopSession((prev) => {
            if (!prev || prev.id !== snap.sessionId) return prev;
            return {
              ...prev,
              participants: prev.participants.map((p) =>
                p.user_id === snap.userId ? { ...p, hp: snap.hp, alive: snap.alive } : p
              ),
            };
          });
        }
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_sessions', filter: `lobby_id=eq.${activeLobbyId}` },
        (payload) => {
          const row = payload.new as GameSessionRecord | undefined;
          if (!row?.id) return;
          syncIncomingCoopSession(row);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lobby_rooms', filter: `id=eq.${activeLobbyId}` },
        () => {
          void refreshLobby();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lobby_members', filter: `lobby_id=eq.${activeLobbyId}` },
        () => {
          void refreshLobby();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lobby_invites', filter: `lobby_id=eq.${activeLobbyId}` },
        () => {
          void refreshLobby();
        }
      )
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ user_id: session.user.id, joined_at: Date.now() });
          await heartbeatLobby(activeLobbyId);
        }
      });

    const hbTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void heartbeatLobby(activeLobbyId);
      }
    }, 3000);

    return () => {
      lobbyChannelRef.current = null;
      window.clearInterval(hbTimer);
      void supabase?.removeChannel(channel);
    };
  }, [activeLobbyId, session?.user, refreshLobby, syncIncomingCoopSession, applyFinalCoopSessionState]);

  // Shared calculator turn-lock clock + auto-release on inactivity expiry
  useEffect(() => {
    if (!sharedCalc.editorId || !sharedCalc.lockExpiresAt) return;
    setNowTick(Date.now());
    const interval = window.setInterval(() => {
      setNowTick(Date.now());
    }, 500);

    let releaseTimer: number | undefined;
    if (activeLobbyId && session?.user?.id === sharedCalc.editorId) {
      const waitMs = Math.max(150, new Date(sharedCalc.lockExpiresAt).getTime() + 150 - Date.now());
      releaseTimer = window.setTimeout(() => {
        void releaseLobbyCalcTurn(activeLobbyId).then((res) => {
          if (res.ok && typeof res.seq === 'number') {
            const releasedState: SharedCalcState = {
              seq: res.seq,
              expression: res.expression ?? sharedCalc.expression,
              resultPreview: res.result_preview ?? sharedCalc.resultPreview,
              editorId: null,
              editorUsername: null,
              lockExpiresAt: null,
              lastKey: null,
            };
            setSharedCalc((prev) => (releasedState.seq > prev.seq ? releasedState : prev));
            void lobbyChannelRef.current?.send({
              type: 'broadcast',
              event: 'calc_state',
              payload: releasedState,
            });
          }
        });
      }, waitMs);
    }

    return () => {
      window.clearInterval(interval);
      if (releaseTimer) window.clearTimeout(releaseTimer);
    };
  }, [
    activeLobbyId,
    session?.user?.id,
    sharedCalc.editorId,
    sharedCalc.lockExpiresAt,
    sharedCalc.expression,
    sharedCalc.resultPreview,
  ]);

  // Leader disconnect detection & automatic leadership transfer after 12s grace window
  const lobbyLeaderId = lobby?.room.leader_id ?? null;
  const lobbyLeaderDisconnectedAt = lobby?.room.leader_disconnected_at ?? null;
  const lobbyLeaderOnline = lobbyLeaderId ? lobbyOnlineIds.has(lobbyLeaderId) : true;

  useEffect(() => {
    if (!activeLobbyId || !lobbyLeaderId || !session?.user || !lobbyPresenceReady) return;
    if (lobbyLeaderId === session.user.id) return;

    if (!lobbyLeaderOnline && !lobbyLeaderDisconnectedAt) {
      const checkDisconnect = () => {
        void reportLeaderDisconnect(activeLobbyId).then((reported) => {
          if (reported) void refreshLobby();
        });
      };
      const initialTimer = window.setTimeout(checkDisconnect, 3500);
      const retryInterval = window.setInterval(checkDisconnect, 2500);
      return () => {
        window.clearTimeout(initialTimer);
        window.clearInterval(retryInterval);
      };
    }

    if (lobbyLeaderDisconnectedAt) {
      const targetAt = new Date(lobbyLeaderDisconnectedAt).getTime() + 12500;
      const waitMs = Math.max(250, targetAt - Date.now());
      const claimTimer = window.setTimeout(() => {
        void claimLeadershipAfterGrace(activeLobbyId).then((claimed) => {
          if (claimed) void refreshLobby();
        });
      }, waitMs);
      return () => window.clearTimeout(claimTimer);
    }
  }, [
    activeLobbyId,
    lobbyLeaderId,
    lobbyLeaderDisconnectedAt,
    lobbyLeaderOnline,
    session?.user,
    lobbyPresenceReady,
    refreshLobby,
  ]);

  const handleIntroComplete = useCallback(() => {
    if (introReturnPhase) {
      setPhase(introReturnPhase);
      setIntroReturnPhase(null);
      return;
    }
    if (session?.user) {
      setPhase('calculator');
    } else {
      setPhase('auth');
    }
  }, [introReturnPhase, session]);

  const handleAuthenticated = useCallback(() => {
    soundEngine.setMusic('ambient');
    setPhase('calculator');
  }, []);

  const handleSignOut = useCallback(async () => {
    if (lobby) {
      await leaveLobby();
    }
    await setPresenceStatus(false);
    await signOutUser();
    setProfile(null);
    setFriendships([]);
    setNotifications([]);
    setLobby(null);
    setActiveCoopSession(null);
    startedCoopIdsRef.current.clear();
    coopOutcomeSentRef.current.clear();
    setFriendsModalOpen(false);
    setNotificationsOpen(false);
    setInviteModalOpen(false);
    setBattleConfig(null);
    setOutcome(null);
    setPhase('auth');
  }, [lobby]);

  const handleCreateRoom = useCallback(async () => {
    if (lobby) {
      showNotice(`Ya estás en la sala privada #${lobby.room.code}.`);
      return;
    }
    const res = await createLobby(4);
    if (!res.ok || !res.lobby) {
      soundEngine.playErrorBeep();
      showNotice(res.message ?? 'No se pudo crear la sala.');
      return;
    }
    soundEngine.playEqualsResult();
    setLobby(res.lobby);
    showNotice(`Sala privada #${res.lobby.room.code} creada.`);
  }, [lobby, showNotice]);

  const handleOpenInviteFriends = useCallback(async () => {
    if (!lobby) {
      const res = await createLobby(4);
      if (!res.ok || !res.lobby) {
        soundEngine.playErrorBeep();
        showNotice(res.message ?? 'No se pudo crear la sala.');
        return;
      }
      setLobby(res.lobby);
      setInviteModalOpen(true);
      return;
    }
    if (lobby.room.leader_id !== profile?.id) {
      soundEngine.playErrorBeep();
      showNotice('Solo el líder de la sala puede enviar invitaciones.');
      return;
    }
    setInviteModalOpen(true);
  }, [lobby, profile?.id, showNotice]);

  const handleInviteFriendToLobby = useCallback(
    async (targetUserId: string, _username?: string) => {
      let current = lobby;
      if (!current) {
        const created = await createLobby(4);
        if (!created.ok || !created.lobby) {
          return { ok: false, message: created.message ?? 'No se pudo crear la sala.' };
        }
        current = created.lobby;
        setLobby(created.lobby);
      }
      const res = await inviteFriendToLobby(current.room.id, targetUserId);
      if (res.ok) {
        await refreshLobby();
      }
      return res;
    },
    [lobby, refreshLobby]
  );

  const handleRespondRoomInvite = useCallback(
    async (inviteId: string, accept: boolean) => {
      const res = await respondLobbyInvite(inviteId, accept);
      if (res.ok && accept && res.lobby) {
        setLobby(res.lobby);
        showNotice(`Te has unido a la sala #${res.lobby.room.code}.`);
      }
      await refreshNotifications();
      return res;
    },
    [refreshNotifications, showNotice]
  );

  const handleLeaveLobby = useCallback(async () => {
    const res = await leaveLobby();
    if (res.ok) {
      setLobby(null);
      setInviteModalOpen(false);
      showNotice('Has abandonado la sala privada.');
    }
  }, [showNotice]);

  const handleReleaseSharedTurn = useCallback(async () => {
    if (!lobby) return;
    calcQueueRef.current = [];
    const res = await releaseLobbyCalcTurn(lobby.room.id);
    if (res.ok && typeof res.seq === 'number') {
      const released: SharedCalcState = {
        seq: res.seq,
        expression: res.expression ?? sharedCalcRef.current.expression,
        resultPreview: res.result_preview ?? sharedCalcRef.current.resultPreview,
        editorId: null,
        editorUsername: null,
        lockExpiresAt: null,
        lastKey: null,
      };
      sharedCalcRef.current = released.seq > sharedCalcRef.current.seq ? released : sharedCalcRef.current;
      setSharedCalc((prev) => (released.seq > prev.seq ? released : prev));
      void lobbyChannelRef.current?.send({
        type: 'broadcast',
        event: 'calc_state',
        payload: released,
      });
    }
  }, [lobby]);

  const drainCalcQueue = useCallback(async () => {
    if (calcWorkerRunningRef.current) return;
    if (!lobby || !profile) {
      calcQueueRef.current = [];
      return;
    }

    calcWorkerRunningRef.current = true;
    try {
      while (calcQueueRef.current.length > 0) {
        const key = calcQueueRef.current.shift()!;
        const current = sharedCalcRef.current;

        if (key === '=') {
          if (lobby.room.leader_id !== profile.id) {
            soundEngine.playErrorBeep();
            const msg = 'EL LÍDER DEBE INICIAR LA BATALLA';
            setSharedCalcError(msg);
            showNotice(msg);
            void submitLobbyCalcInput(lobby.room.id, '=', current.expression, current.resultPreview);
            calcQueueRef.current = [];
            break;
          }

          const evalRes = evaluateExpression(current.expression || '0');
          if (!evalRes.ok) {
            soundEngine.playErrorBeep();
            setSharedCalcError(evalRes.message);
            calcQueueRef.current = [];
            break;
          }

          soundEngine.playEqualsResult();
          const diffProfile = buildDifficultyProfile(
            evalRes.value,
            evalRes.primaryOperator,
            profile.current_streak,
            profile.wins
          );

          // Pre-check team's minimum unlocked level client-side before requesting battle start
          let roomMinUnlocked = Math.max(1, Math.min(1000, profile.max_level_reached || profile.level || 1));
          let limitingUsername: string | null = null;
          if (lobby.members.length > 0) {
            roomMinUnlocked = 1000;
            for (const m of lobby.members) {
              const mUnlocked = Math.max(
                1,
                Math.min(1000, m.player.max_level_reached || m.player.level || 1)
              );
              if (mUnlocked < roomMinUnlocked) {
                roomMinUnlocked = mUnlocked;
                limitingUsername = m.player.username;
              }
            }
          }

          if (diffProfile.level > roomMinUnlocked) {
            soundEngine.playErrorBeep();
            setLockedNotice({
              attemptedLevel: diffProfile.level,
              maxUnlockedLevel: roomMinUnlocked,
              blockingUsername: limitingUsername === profile.username ? null : limitingUsername,
            });
            calcQueueRef.current = [];
            break;
          }

          const startRes = await startCoopBattle({
            lobbyId: lobby.room.id,
            expression: evalRes.normalizedExpression,
            formattedResult: evalRes.formatted,
            resultValue: evalRes.value,
            operator: evalRes.primaryOperator,
            difficultyLevel: diffProfile.level,
            durationMs: diffProfile.durationMs,
            maxHp: 20,
          });

          if (!startRes.ok || !startRes.session) {
            soundEngine.playErrorBeep();
            if (startRes.code === 'LEVEL_LOCKED' || startRes.code === 'TEAM_LEVEL_LOCKED') {
              setLockedNotice({
                attemptedLevel: startRes.attempted_level ?? diffProfile.level,
                maxUnlockedLevel: startRes.unlocked_level ?? roomMinUnlocked,
                blockingUsername:
                  startRes.blocking_username === profile.username
                    ? null
                    : startRes.blocking_username ?? null,
              });
            } else {
              const errMsg = startRes.message ?? 'No se pudo iniciar la batalla cooperativa.';
              setSharedCalcError(errMsg);
              showNotice(errMsg);
            }
            calcQueueRef.current = [];
            void refreshLobby();
            break;
          }
          setLockedNotice(null);

          const nextState: SharedCalcState = {
            seq: current.seq + 1,
            expression: startRes.session.expression,
            resultPreview: startRes.session.formatted_result,
            editorId: null,
            editorUsername: null,
            lockExpiresAt: null,
            lastKey: '=',
          };
          sharedCalcRef.current = nextState;
          setSharedCalc((prev) => (nextState.seq > prev.seq ? nextState : prev));
          void lobbyChannelRef.current?.send({
            type: 'broadcast',
            event: 'calc_state',
            payload: nextState,
          });
          void lobbyChannelRef.current?.send({
            type: 'broadcast',
            event: 'session_started',
            payload: { session: startRes.session },
          });
          syncIncomingCoopSession(startRes.session);
          calcQueueRef.current = [];
          break;
        }

        const next = applyCalculatorKey(current.expression, current.resultPreview, key);
        const res = await submitLobbyCalcInput(
          lobby.room.id,
          key,
          next.expression,
          next.resultPreview
        );

        if (!res.ok) {
          soundEngine.playErrorBeep();
          setSharedCalcError(res.message ?? 'Turno ocupado.');
          calcQueueRef.current = [];
          void refreshLobby();
          break;
        }

        const nextState: SharedCalcState = {
          seq: res.seq ?? current.seq + 1,
          expression: res.expression ?? next.expression,
          resultPreview: res.result_preview ?? next.resultPreview,
          editorId: res.editor_id ?? null,
          editorUsername: res.editor_username ?? null,
          lockExpiresAt: res.lock_expires_at ?? null,
          lastKey: key,
        };
        sharedCalcRef.current = nextState;
        setSharedCalc((prev) => (nextState.seq > prev.seq ? nextState : prev));
        void lobbyChannelRef.current?.send({
          type: 'broadcast',
          event: 'calc_state',
          payload: nextState,
        });
      }
    } finally {
      calcWorkerRunningRef.current = false;
    }
  }, [lobby, profile, showNotice, refreshLobby, syncIncomingCoopSession]);

  const handleSharedCalcKeyPress = useCallback(
    (key: string) => {
      if (!lobby || !profile) return;

      setSharedCalcError(null);
      setLockedNotice(null);
      setSharedActiveKey(key);
      window.setTimeout(() => {
        setSharedActiveKey((cur) => (cur === key ? null : cur));
      }, 110);

      if (key !== '=') {
        const isOp = key === '+' || key === '-' || key === '*' || key === '/';
        if (isOp) {
          soundEngine.playOperatorPress();
        } else {
          soundEngine.playKeyPress();
        }
      }

      if (calcQueueRef.current.length < 12) {
        calcQueueRef.current.push(key);
        void drainCalcQueue();
      }
    },
    [lobby, profile, drainCalcQueue]
  );

  const handleTriggerFracture = useCallback(
    async (config: BattleConfig, rawExpression: string) => {
      setLockedNotice(null);
      let finalConfig = config;

      if (session?.user) {
        const res = await startSoloBattle(rawExpression, config.formattedResult);
        if (!res.ok || !res.session) {
          soundEngine.playErrorBeep();
          if (res.code === 'LEVEL_LOCKED') {
            setLockedNotice({
              attemptedLevel: res.attempted_level ?? config.difficulty.level,
              maxUnlockedLevel:
                res.unlocked_level ??
                Math.max(1, Math.min(1000, profileRef.current?.max_level_reached || 1)),
            });
            if (session.user.id) {
              void fetchUserProfile(session.user.id).then((fresh) => {
                if (fresh) setProfile(fresh);
              });
            }
          } else {
            showNotice(res.message ?? 'No se pudo iniciar el combate.');
          }
          return;
        }

        const authDiff = buildDifficultyProfileForLevel(
          res.session.difficulty_level,
          res.session.operator,
          profileRef.current?.current_streak ?? config.streakAtStart
        );
        finalConfig = {
          ...config,
          expression: res.session.expression,
          formattedResult: res.session.formatted_result,
          resultValue: res.session.result_value,
          operator: res.session.operator,
          soloSessionId: res.session.id,
          difficulty: {
            ...authDiff,
            durationMs: res.session.duration_ms,
          },
        };
      }

      setBattleConfig(finalConfig);
      setRawExpr(rawExpression);
      setOutcome(null);
      setPhase('fracturing');
    },
    [session?.user, showNotice]
  );

  const handleFractureReady = useCallback(() => {
    const coopSess = activeCoopSessionRef.current;
    if (coopSess && coopSess.status === 'fracturing') {
      void markCoopSessionActive(coopSess.id);
    }
    setPhase('combat');
  }, []);

  const handleCoopHeartMove = useCallback(
    (x: number, y: number, hp: number, alive: boolean) => {
      const sess = activeCoopSessionRef.current;
      const uid = profileRef.current?.id;
      if (!sess || !uid || !lobbyChannelRef.current) return;

      const snap: CoopHeartSnapshot = {
        sessionId: sess.id,
        userId: uid,
        x,
        y,
        hp,
        alive,
        seq: ++heartSeqRef.current,
      };
      void lobbyChannelRef.current.send({
        type: 'broadcast',
        event: 'heart_pos',
        payload: snap,
      });
    },
    []
  );

  const handleCoopStateChange = useCallback(
    async (hp: number, alive: boolean, survivalMs: number, attacksDodged = 0) => {
      const sess = activeCoopSessionRef.current;
      const uid = profileRef.current?.id;
      if (!sess || !uid) return;

      setActiveCoopSession((prev) => {
        if (!prev || prev.id !== sess.id) return prev;
        return {
          ...prev,
          participants: prev.participants.map((p) =>
            p.user_id === uid ? { ...p, hp, alive, survival_ms: survivalMs, attacks_dodged: attacksDodged } : p
          ),
        };
      });

      const res = await reportCoopPlayerState(sess.id, hp, alive, survivalMs, attacksDodged);
      if (res.ok && res.session) {
        setActiveCoopSession(res.session);
        if (res.team_lost || res.session.status === 'lost') {
          coopOutcomeSentRef.current.add(res.session.id);
          void lobbyChannelRef.current?.send({
            type: 'broadcast',
            event: 'session_outcome',
            payload: { session: res.session },
          });
          applyFinalCoopSessionState(res.session);
        }
      }
    },
    [applyFinalCoopSessionState]
  );

  const handleBattleComplete = useCallback(
    async (result: BattleResult) => {
      setOutcome(result);
      setPhase('outcome');

      if (battleConfig?.coopSessionId) {
        const coopId = battleConfig.coopSessionId;
        const localUid = session?.user?.id ?? profileRef.current?.id;

        if (!coopOutcomeSentRef.current.has(coopId)) {
          coopOutcomeSentRef.current.add(coopId);

          if (result.won) {
            let syncRes = await completeCoopBattle(
              coopId,
              result.attacksDodged,
              result.hpRemaining
            );
            if (!syncRes.ok && syncRes.code === 'TOO_EARLY') {
              await new Promise((r) => window.setTimeout(r, 650));
              syncRes = await completeCoopBattle(
                coopId,
                result.attacksDodged,
                result.hpRemaining
              );
            }

            if (syncRes.ok && syncRes.session) {
              const s = syncRes.session;
              const localP = s.participants.find((p) => p.user_id === localUid);
              setActiveCoopSession(s);
              if (syncRes.profile) {
                setProfile(syncRes.profile);
              } else if (localUid) {
                void fetchUserProfile(localUid).then((fresh) => {
                  if (fresh) setProfile(fresh);
                });
              }
              setOutcome((prev) =>
                prev
                  ? {
                      ...prev,
                      won: s.status === 'won',
                      survivalMs: localP?.survival_ms ?? prev.survivalMs,
                      hpRemaining: localP?.hp ?? prev.hpRemaining,
                      rewardPoints: localP?.reward_points ?? s.reward_points,
                      allSurvived: s.all_survived,
                      bonusPoints: s.bonus_points,
                      newlyUnlockedLevel: s.status === 'won' ? (localP?.level_unlocked ?? null) : null,
                      unlockedLevelBefore: localP?.unlocked_level_before,
                      unlockedLevelAfter: localP?.unlocked_level_after,
                      coopParticipants: s.participants,
                    }
                  : prev
              );
              void lobbyChannelRef.current?.send({
                type: 'broadcast',
                event: 'session_outcome',
                payload: { session: s },
              });
            }
          } else {
            const reportRes = await reportCoopPlayerState(
              coopId,
              0,
              false,
              result.survivalMs,
              result.attacksDodged
            );
            if (reportRes.ok && reportRes.session) {
              const s = reportRes.session;
              const localP = s.participants.find((p) => p.user_id === localUid);
              setActiveCoopSession(s);
              setOutcome((prev) =>
                prev
                  ? {
                      ...prev,
                      won: s.status === 'won',
                      survivalMs: localP?.survival_ms ?? prev.survivalMs,
                      hpRemaining: localP?.hp ?? 0,
                      rewardPoints: localP?.reward_points ?? s.reward_points,
                      allSurvived: false,
                      bonusPoints: 0,
                      newlyUnlockedLevel: null,
                      coopParticipants: s.participants,
                    }
                  : prev
              );
            }
            if (localUid) {
              window.setTimeout(() => {
                void fetchUserProfile(localUid).then((fresh) => {
                  if (fresh) setProfile(fresh);
                });
              }, 250);
            }
          }
          void refreshLobby();
        } else {
          const finalSess = activeCoopSessionRef.current;
          if (finalSess && finalSess.id === coopId && (finalSess.status === 'won' || finalSess.status === 'lost')) {
            const localP = finalSess.participants.find((p) => p.user_id === localUid);
            setOutcome((prev) =>
              prev
                ? {
                    ...prev,
                    won: finalSess.status === 'won',
                    survivalMs: localP?.survival_ms ?? prev.survivalMs,
                    hpRemaining: localP?.hp ?? prev.hpRemaining,
                    rewardPoints: localP?.reward_points ?? finalSess.reward_points,
                    allSurvived: finalSess.all_survived,
                    bonusPoints: finalSess.bonus_points,
                    newlyUnlockedLevel: finalSess.status === 'won' ? (localP?.level_unlocked ?? null) : null,
                    unlockedLevelBefore: localP?.unlocked_level_before,
                    unlockedLevelAfter: localP?.unlocked_level_after,
                    coopParticipants: finalSess.participants,
                  }
                : prev
            );
          }
        }
        return;
      }

      if (session?.user) {
        const synced = await recordBattleOnServer({
          sessionId: battleConfig?.soloSessionId,
          expression: result.expression,
          resultValue: result.resultValue,
          operator: result.operator,
          difficultyLevel: result.difficultyLevel,
          won: result.won,
          survivalMs: result.survivalMs,
          hpRemaining: result.hpRemaining,
          attacksDodged: result.attacksDodged,
        });

        if (synced?.profile) {
          setProfile(synced.profile);
        }
        if (synced?.ok !== false) {
          setOutcome((prev) =>
            prev
              ? {
                  ...prev,
                  rewardPoints: synced?.battle?.reward_points ?? prev.rewardPoints,
                  unlockedLevelBefore: synced?.unlocked_level_before ?? prev.unlockedLevelBefore,
                  unlockedLevelAfter: synced?.unlocked_level_after ?? prev.unlockedLevelAfter,
                  newlyUnlockedLevel: result.won ? (synced?.level_unlocked ?? null) : null,
                  phaseReached: synced?.phase_reached ?? prev.phaseReached,
                  phaseProgress: synced?.phase_progress ?? prev.phaseProgress,
                }
              : prev
          );
        }
      }
    },
    [session, battleConfig?.coopSessionId, battleConfig?.soloSessionId, refreshLobby]
  );

  const handleRetryBattle = useCallback(async () => {
    if (!battleConfig || battleConfig.coopSessionId) return;
    setOutcome(null);

    let nextSoloSessionId: string | undefined = battleConfig.soloSessionId;
    if (session?.user) {
      const retryStart = await startSoloBattle(
        rawExpr || battleConfig.expression,
        battleConfig.formattedResult
      );
      if (!retryStart.ok || !retryStart.session) {
        soundEngine.playErrorBeep();
        showNotice(retryStart.message ?? 'No se pudo reiniciar el combate.');
        setPhase('calculator');
        return;
      }
      nextSoloSessionId = retryStart.session.id;
    }

    const updatedConfig: BattleConfig = {
      ...battleConfig,
      soloSessionId: nextSoloSessionId,
      streakAtStart: profile?.current_streak ?? 0,
    };
    setBattleConfig(updatedConfig);
    soundEngine.setMusic('combat', updatedConfig.difficulty.level);
    setPhase('combat');
  }, [battleConfig, profile?.current_streak, rawExpr, session?.user, showNotice]);

  const handleReturnToCalculator = useCallback(() => {
    setPhase('reforming');
    window.setTimeout(() => {
      setOutcome(null);
      setBattleConfig(null);
      setActiveCoopSession(null);
      setTipIndex((i) => (i + 1) % TACTICAL_TIPS.length);
      setPhase('calculator');
      if (lobby) {
        void refreshLobby();
      }
    }, settings.visual.reduceMotion ? 80 : 580);
  }, [settings.visual.reduceMotion, lobby, refreshLobby]);

  const handleReplayIntro = useCallback((from: 'auth' | 'calculator') => {
    setIntroReturnPhase(from);
    setPhase('intro');
  }, []);

  const handleUpdateRecoveryPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await updatePassword(newPasswordInput);
    setRecoveryStatus(res.message ?? null);
    if (res.ok) {
      window.setTimeout(() => {
        setRecoveryOpen(false);
        setNewPasswordInput('');
        setRecoveryStatus(null);
      }, 1200);
    }
  };

  return (
    <div
      className={`min-h-dvh w-full rpg-stage-bg text-[var(--text-warm)] relative flex flex-col ${
        settings.visual.reduceMotion ? 'reduce-motion' : ''
      }`}
    >
      {/* Subtle CRT Scanline Layer */}
      {settings.visual.effectIntensity > 0.05 && <div className="crt-scanlines" aria-hidden="true" />}

      {/* PHASE: CINEMATIC INTRO */}
      {phase === 'intro' && (
        <IntroSequence
          onComplete={handleIntroComplete}
          reduceMotion={settings.visual.reduceMotion}
        />
      )}

      {/* PHASE: AUTHENTICATION */}
      {phase === 'auth' && authReady && (
        <AuthScreen
          onAuthenticated={handleAuthenticated}
          onReplayIntro={() => handleReplayIntro('auth')}
        />
      )}

      {/* PHASE: MAIN GAME (CALCULATOR + COMBAT) */}
      {(phase === 'calculator' ||
        phase === 'fracturing' ||
        phase === 'combat' ||
        phase === 'outcome' ||
        phase === 'reforming') &&
        !profile && (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
            <div className="rpg-panel px-6 py-5 space-y-2 animate-panel-enter">
              <div className="font-pixel text-xs text-[#f4f4f2] animate-blink-prompt">
                SINCRONIZANDO CÁMARA...
              </div>
              <p className="text-xs font-mono-rpg text-[#9a9aa2]">
                Cargando archivo del calculista
              </p>
            </div>
          </div>
        )}

      {(phase === 'calculator' ||
        phase === 'fracturing' ||
        phase === 'combat' ||
        phase === 'outcome' ||
        phase === 'reforming') &&
        profile && (
          <>
            <TopBar
              profile={profile}
              inCombat={phase === 'fracturing' || phase === 'combat' || phase === 'reforming'}
              inLobby={Boolean(lobby)}
              unreadNotifications={
                notifications.filter((n) => {
                  const notExpired =
                    !n.expires_at || new Date(n.expires_at).getTime() > Date.now();
                  const isActionable =
                    n.type === 'friend_request' || n.type === 'room_invite';
                  return notExpired && (!n.read_at || isActionable);
                }).length
              }
              pendingRequestsCount={
                friendships.filter(
                  (f) => f.status === 'pending' && f.addressee_id === profile.id
                ).length
              }
              onOpenFriends={() => setFriendsModalOpen(true)}
              onOpenNotifications={() => setNotificationsOpen(true)}
              onCreateRoom={handleCreateRoom}
              onInviteFriends={handleOpenInviteFriends}
              onOpenProfile={(tab) => setProfileModalTab(tab)}
              onOpenAvatarEditor={() => setAvatarEditorOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
              onSignOut={handleSignOut}
            />

            {statusNotice && (
              <div className="fixed top-16 right-4 z-50 px-3.5 py-2 rpg-panel text-xs font-mono-rpg text-[#f4f4f2] animate-panel-enter">
                {statusNotice}
              </div>
            )}

            <main
              className="flex-1 flex flex-col items-center justify-center relative pb-10"
              style={{
                transform:
                  settings.visual.uiScale !== 1
                    ? `scale(${settings.visual.uiScale})`
                    : undefined,
                transformOrigin: 'center center',
              }}
            >
              {phase === 'calculator' && (
                <div className="animate-panel-enter flex flex-col items-center px-4 py-6 w-full max-w-[740px]">
                  {lobby && (
                    <LobbyPanel
                      lobby={lobby}
                      currentUserId={profile.id}
                      lobbyOnlineIds={lobbyOnlineIds}
                      canStartBattle
                      onOpenInviteModal={() => setInviteModalOpen(true)}
                      onCancelInvite={async (inviteId) => {
                        await cancelLobbyInvite(inviteId);
                        await refreshLobby();
                      }}
                      onLeaveLobby={handleLeaveLobby}
                      onStartBattle={() => {
                        void handleSharedCalcKeyPress('=');
                      }}
                      onViewPlayer={(p) => setViewingMemberProfile(p)}
                    />
                  )}

                  {(() => {
                    const lockValid =
                      Boolean(sharedCalc.editorId) &&
                      Boolean(sharedCalc.lockExpiresAt) &&
                      new Date(sharedCalc.lockExpiresAt!).getTime() > nowTick;
                    const activeEditorId = lockValid ? sharedCalc.editorId : null;
                    const activeEditorName = lockValid ? sharedCalc.editorUsername : null;
                    const isLeader = lobby ? lobby.room.leader_id === profile.id : true;
                    const maxUnlocked = Math.max(
                      1,
                      Math.min(1000, profile.max_level_reached || profile.level || 1)
                    );
                    let teamMaxUnlocked = maxUnlocked;
                    let teamLimitingUsername: string | null = null;
                    if (lobby?.members.length) {
                      teamMaxUnlocked = 1000;
                      for (const m of lobby.members) {
                        const mLevel = Math.max(
                          1,
                          Math.min(1000, m.player.max_level_reached || m.player.level || 1)
                        );
                        if (mLevel < teamMaxUnlocked) {
                          teamMaxUnlocked = mLevel;
                          teamLimitingUsername =
                            m.player.username === profile.username ? null : m.player.username;
                        }
                      }
                    }

                    return (
                      <CalculatorController
                        winStreak={profile.current_streak}
                        totalVictories={profile.wins}
                        maxUnlockedLevel={maxUnlocked}
                        teamMaxUnlockedLevel={lobby ? teamMaxUnlocked : undefined}
                        teamLimitingUsername={lobby ? teamLimitingUsername : null}
                        externalLockedNotice={lockedNotice}
                        disabled={false}
                        externalExpression={lobby ? sharedCalc.expression : undefined}
                        externalResult={lobby ? sharedCalc.resultPreview : undefined}
                        sharedMode={
                          lobby
                            ? {
                                editorUsername: activeEditorName,
                                isOwnTurn: activeEditorId === profile.id,
                                lockedByOther:
                                  Boolean(activeEditorId) && activeEditorId !== profile.id,
                                isLeader,
                                externalError: sharedCalcError,
                                activeKeyOverride: sharedActiveKey,
                                onKeyPress: (k) => {
                                  void handleSharedCalcKeyPress(k);
                                },
                                onReleaseTurn: () => {
                                  void handleReleaseSharedTurn();
                                },
                              }
                            : undefined
                        }
                        onTriggerFracture={handleTriggerFracture}
                      />
                    );
                  })()}

                  {settings.gameplay.showTips && (
                    <div className="mt-5 max-w-sm px-3.5 py-2 border border-[#222227] bg-[#0a0a0c]/90 text-[11px] font-mono-rpg text-[#9a9aa2] text-center">
                      <span className="text-[#f4f4f2] font-display mr-1.5">NOTA:</span>
                      {TACTICAL_TIPS[tipIndex]}
                    </div>
                  )}
                </div>
              )}

              {(phase === 'fracturing' ||
                phase === 'combat' ||
                phase === 'outcome' ||
                phase === 'reforming') &&
                battleConfig && (
                  <BattleStage
                    phase={phase}
                    config={battleConfig}
                    rawExpression={rawExpr}
                    settings={settings}
                    outcome={outcome}
                    localUserId={profile.id}
                    coopParticipants={
                      activeCoopSession?.id === battleConfig.coopSessionId
                        ? activeCoopSession?.participants
                        : battleConfig.participants
                    }
                    onRegisterScene={(scene) => {
                      battleSceneRef.current = scene;
                    }}
                    onCoopHeartMove={handleCoopHeartMove}
                    onCoopStateChange={handleCoopStateChange}
                    onFractureReady={handleFractureReady}
                    onBattleComplete={handleBattleComplete}
                    onRetry={handleRetryBattle}
                    onReturnToCalculator={handleReturnToCalculator}
                  />
                )}
            </main>

            {profileModalTab && (
              <ProfileModal
                profile={profile}
                isOwnProfile
                initialTab={profileModalTab}
                onProfileUpdated={setProfile}
                onClose={() => setProfileModalTab(null)}
              />
            )}

            {avatarEditorOpen && (
              <AvatarCropModal
                profile={profile}
                onProfileUpdated={setProfile}
                onClose={() => setAvatarEditorOpen(false)}
              />
            )}

            {friendsModalOpen && (
              <FriendsModal
                currentUserId={profile.id}
                friendships={friendships}
                onlineUserIds={onlineUserIds}
                canInviteToRoom={!lobby || lobby.room.leader_id === profile.id}
                onRefreshFriendships={refreshFriendships}
                onInviteFriend={async (targetPlayer) => {
                  const res = await handleInviteFriendToLobby(targetPlayer.id, targetPlayer.username);
                  if (res.ok) {
                    showNotice(`Invitación enviada a ${targetPlayer.username}.`);
                    setFriendsModalOpen(false);
                  } else {
                    soundEngine.playErrorBeep();
                    showNotice(res.message ?? 'No se pudo invitar a la sala.');
                  }
                }}
                onNotify={showNotice}
                onClose={() => setFriendsModalOpen(false)}
              />
            )}

            {notificationsOpen && (
              <NotificationsModal
                notifications={notifications}
                onRefreshNotifications={refreshNotifications}
                onRefreshFriendships={refreshFriendships}
                onRespondRoomInvite={handleRespondRoomInvite}
                onClose={() => setNotificationsOpen(false)}
              />
            )}

            {inviteModalOpen && lobby && (
              <InviteFriendsModal
                friendships={friendships}
                onlineUserIds={onlineUserIds}
                lobbyMembers={lobby.members}
                pendingInvites={lobby.invites}
                onInviteFriend={handleInviteFriendToLobby}
                onCancelInvite={async (inviteId) => {
                  await cancelLobbyInvite(inviteId);
                  await refreshLobby();
                }}
                onClose={() => setInviteModalOpen(false)}
              />
            )}

            {viewingMemberProfile && (
              <ProfileModal
                profile={viewingMemberProfile}
                isOwnProfile={viewingMemberProfile.id === profile.id}
                onClose={() => setViewingMemberProfile(null)}
              />
            )}

            {settingsOpen && (
              <SettingsModal
                profile={profile}
                email={session?.user?.email}
                settings={settings}
                onChangeSettings={setSettings}
                onProfileUpdated={setProfile}
                onReplayIntro={() => handleReplayIntro('calculator')}
                onSignOut={handleSignOut}
                onClose={() => setSettingsOpen(false)}
              />
            )}
          </>
        )}

      {/* Password Recovery Reset Modal */}
      {recoveryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4">
          <form
            onSubmit={handleUpdateRecoveryPassword}
            className="w-full max-w-sm rpg-panel p-5 space-y-4"
          >
            <h2 className="font-pixel text-xs text-[#f4f4f2]">NUEVA CONTRASEÑA</h2>
            <input
              type="password"
              value={newPasswordInput}
              onChange={(e) => setNewPasswordInput(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              className="rpg-input"
            />
            {recoveryStatus && <p className="text-xs text-[#f4f4f2]">{recoveryStatus}</p>}
            <div className="flex gap-2">
              <button type="submit" className="rpg-btn rpg-btn--primary flex-1 text-xs py-2">
                ACTUALIZAR
              </button>
              <button
                type="button"
                onClick={() => setRecoveryOpen(false)}
                className="rpg-btn text-xs py-2"
              >
                CERRAR
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Persistent Integrated Credits */}
      <CreditsBadge />
    </div>
  );
};

export default App;
