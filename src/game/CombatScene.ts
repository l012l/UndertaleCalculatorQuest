import Phaser from 'phaser';
import {
  ensureParticipantAvatarTexture,
  registerCombatTextures,
  resolveHeartTextureKey,
} from './textures';
import { computeIndividualRewardPreview } from './difficulty';
import { createSeededRng } from './prng';
import { soundEngine } from '../audio/soundEngine';
import type {
  AttackId,
  BattleConfig,
  BattleResult,
  BattleTelemetry,
  GameSessionParticipant,
  KeyBindings,
} from '../types/game';

export interface TouchInputVector {
  x: number;
  y: number;
}

export interface CombatSceneHooks {
  config: BattleConfig;
  keyBindings: KeyBindings;
  screenShakeEnabled: boolean;
  reduceMotion: boolean;
  getTouchVector: () => TouchInputVector;
  onTelemetry: (telemetry: BattleTelemetry) => void;
  onBattleComplete: (result: BattleResult) => void;
  onCoopHeartMove?: (x: number, y: number, hp: number, alive: boolean) => void;
  onCoopStateChange?: (hp: number, alive: boolean, survivalMs: number, attacksDodged: number) => void;
}

interface RemoteHeartActor {
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  avatar: Phaser.GameObjects.Image;
  crown?: Phaser.GameObjects.Image;
  targetX: number;
  targetY: number;
  hp: number;
  alive: boolean;
  slotIndex: number;
}

interface ProjectileMeta {
  vx: number;
  vy: number;
  ax?: number;
  ay?: number;
  curveAmp?: number;
  curveFreq?: number;
  baseX?: number;
  ageMs: number;
  maxAgeMs: number;
  spin?: number;
}

const ATTACK_LABELS: Record<AttackId, string> = {
  dedos_operador: 'DEDOS DE OPERADOR',
  lluvia_cifras: 'LLUVIA DE CIFRAS',
  parentesis_cerrados: 'PARÉNTESIS CERRADOS',
  multiplicacion: 'RED DE MULTIPLICACIÓN',
  division: 'CORTE DE DIVISIÓN',
  raiz_cuadrada: 'RAÍZ CUADRADA',
  manos_operador: 'MANOS DEL OPERADOR',
  resta_vacia: 'SUSTRACCIÓN VACÍA',
  ecuacion_fracturada: 'ECUACIÓN FRACTURADA',
};

const BOSS_QUIPS = [
  'Cada dígito reclama su peso.',
  'Tus reflejos desafían la ecuación.',
  '¿Podrás esquivar el resultado exacto?',
  'Las manos trazan la ley del cálculo.',
  'La grieta observa cada movimiento.',
];

export class CombatScene extends Phaser.Scene {
  private hooks: CombatSceneHooks;

  private readonly sceneW = 500;
  private readonly arenaX = 50;
  private readonly arenaY = 112;
  private readonly arenaW = 400;
  private readonly arenaH = 294;

  private player!: Phaser.Physics.Arcade.Image;
  private localLabel: Phaser.GameObjects.Text | null = null;
  private localAvatar: Phaser.GameObjects.Image | null = null;
  private localCrown: Phaser.GameObjects.Image | null = null;
  private remoteHearts = new Map<string, RemoteHeartActor>();
  private projectiles!: Phaser.Physics.Arcade.Group;
  private telegraphLayer!: Phaser.GameObjects.Graphics;
  private arenaBorder!: Phaser.GameObjects.Graphics;

  private leftHand!: Phaser.GameObjects.Image;
  private rightHand!: Phaser.GameObjects.Image;
  private bossCoreText!: Phaser.GameObjects.Text;

  private rng: () => number = Math.random;
  private isCoop = false;
  private eliminated = false;
  private hp = 20;
  private maxHp = 20;
  private elapsedMs = 0;
  private playerSurvivalMs = 0;
  private playerDodgedAtElim = 0;
  private invulnerableUntil = 0;
  private attacksDodged = 0;
  private nextAttackAt = 550;
  private attackWaveIndex = 0;
  private currentAttackLabel = 'EN POSICIÓN';
  private bossStateText = 'LA MANO DEL RESULTADO te observa.';
  private ended = false;
  private lastTelemetryAt = 0;
  private lastPosBroadcastAt = 0;
  private lastStateSyncAt = 0;
  private customAddedKeys: Phaser.Input.Keyboard.Key[] = [];

  private keyMap: Record<string, Phaser.Input.Keyboard.Key> = {};
  private arrowKeys!: Phaser.Types.Input.Keyboard.CursorKeys;
  private activeTimers: Phaser.Time.TimerEvent[] = [];
  private sceneCreated = false;

  constructor(hooks: CombatSceneHooks) {
    super({ key: 'CombatScene' });
    this.hooks = hooks;
  }

  public updateVisualPrefs(
    screenShakeEnabled: boolean,
    reduceMotion: boolean,
    keyBindings: KeyBindings
  ): void {
    this.hooks.screenShakeEnabled = screenShakeEnabled;
    this.hooks.reduceMotion = reduceMotion;
    this.hooks.keyBindings = keyBindings;
    if (this.sceneCreated && this.input?.keyboard) {
      this.setupCustomKeys();
    }
  }

  public create(): void {
    registerCombatTextures(this);

    const { config } = this.hooks;
    this.isCoop = Boolean(config.coopSessionId);
    this.rng = createSeededRng(config.seed ?? Math.floor(Math.random() * 2147483640) + 1);
    this.hp = config.maxHp;
    this.maxHp = config.maxHp;
    this.eliminated = false;
    this.elapsedMs = 0;
    this.playerSurvivalMs = 0;
    this.playerDodgedAtElim = 0;
    this.attacksDodged = 0;
    this.ended = false;
    this.nextAttackAt = 580;
    this.attackWaveIndex = 0;
    this.lastStateSyncAt = 0;
    this.remoteHearts.clear();

    const localParticipant = config.participants?.find((p) => p.user_id === config.localUserId);
    const localSlot = localParticipant?.slot_index ?? 0;
    if (localParticipant) {
      this.hp = localParticipant.hp;
      this.maxHp = localParticipant.max_hp;
      this.eliminated = !localParticipant.alive;
      if (localParticipant.survival_ms && !localParticipant.alive) {
        this.playerSurvivalMs = localParticipant.survival_ms;
      }
      if (localParticipant.attacks_dodged) {
        this.attacksDodged = localParticipant.attacks_dodged;
        this.playerDodgedAtElim = localParticipant.attacks_dodged;
      }
    }

    // Reconnection catch-up to synchronized session elapsed time & deterministic RNG phase
    if (this.isCoop && config.startAtMs) {
      const catchup = Math.max(0, Math.min(config.difficulty.durationMs - 250, Date.now() - config.startAtMs));
      if (catchup > 500) {
        this.elapsedMs = catchup;
        while (this.nextAttackAt < catchup) {
          this.attackWaveIndex++;
          this.attacksDodged++;
          this.rng();
          this.rng();
          this.nextAttackAt += config.difficulty.attackIntervalMs + 650;
        }
      }
    }

    // Pure deep black backdrop
    this.cameras.main.setBackgroundColor('#050506');

    // Crisp monochrome result sigil above the arena
    this.bossCoreText = this.add
      .text(this.sceneW / 2, 54, `= ${config.formattedResult}`, {
        fontFamily: '"Silkscreen", monospace',
        fontSize: '18px',
        color: '#f4f4f2',
      })
      .setOrigin(0.5)
      .setAlpha(0.85);

    // Pure black arena interior + razor-clean 2px white border
    const arenaBg = this.add.graphics();
    arenaBg.fillStyle(0x030304, 1);
    arenaBg.fillRect(this.arenaX, this.arenaY, this.arenaW, this.arenaH);

    this.arenaBorder = this.add.graphics();
    this.drawArenaBorder(0xf4f4f2);

    this.telegraphLayer = this.add.graphics();

    // Articulated Monochrome Boss Hands with 3 animation frames (idle / telegraph / cast)
    this.leftHand = this.add
      .image(this.sceneW / 2 - 122, 56, 'boss-hand-left-idle')
      .setScale(1.12);
    this.rightHand = this.add
      .image(this.sceneW / 2 + 122, 56, 'boss-hand-right-idle')
      .setScale(1.12);

    // Natural floating cadence
    this.tweens.add({
      targets: this.leftHand,
      y: '+=6',
      angle: -4,
      duration: 1250,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.tweens.add({
      targets: this.rightHand,
      y: '-=6',
      angle: 4,
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    const pad = 12;
    this.physics.world.setBounds(
      this.arenaX + pad,
      this.arenaY + pad,
      this.arenaW - pad * 2,
      this.arenaH - pad * 2
    );

    const spawnCount = Math.max(1, config.participants?.length ?? 1);
    const spawnOffsetX =
      this.isCoop && spawnCount > 1 ? (localSlot - (spawnCount - 1) / 2) * 44 : 0;
    const localTexture = resolveHeartTextureKey(localSlot, localParticipant?.heart_color);

    // Spawn remote teammates' pixel hearts: unified crimson red (#c82832),
    // distinguished by avatar emblem + username + leader crown
    if (this.isCoop && config.participants) {
      for (const p of config.participants) {
        if (p.user_id === config.localUserId) continue;
        const rOffsetX = (p.slot_index - (spawnCount - 1) / 2) * 44;
        const rx = this.arenaX + this.arenaW / 2 + rOffsetX;
        const ry = this.arenaY + this.arenaH / 2;
        const tex = resolveHeartTextureKey(p.slot_index, p.heart_color);

        const rSprite = this.add
          .image(rx, ry, tex)
          .setScale(0.72)
          .setDepth(18)
          .setAlpha(p.alive ? 0.92 : 0.22);

        const avatarKey = ensureParticipantAvatarTexture(
          this,
          p.user_id,
          p.username,
          p.avatar_url
        );
        const rAvatar = this.add
          .image(rx, ry - 30, avatarKey)
          .setScale(0.95)
          .setDepth(19)
          .setAlpha(p.alive ? 0.96 : 0.35);

        const rLabel = this.add
          .text(rx, ry - 18, p.username, {
            fontFamily: '"IBM Plex Mono", monospace',
            fontSize: '9px',
            color: p.alive ? '#d4d4dc' : '#64646d',
            stroke: '#050506',
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setDepth(19);

        let rCrown: Phaser.GameObjects.Image | undefined;
        if (p.is_leader) {
          rCrown = this.add
            .image(rx, ry - 41, 'pixel-crown')
            .setScale(0.9)
            .setDepth(20)
            .setAlpha(p.alive ? 1 : 0.45);
        }

        this.remoteHearts.set(p.user_id, {
          sprite: rSprite,
          label: rLabel,
          avatar: rAvatar,
          crown: rCrown,
          targetX: rx,
          targetY: ry,
          hp: p.hp,
          alive: p.alive,
          slotIndex: p.slot_index,
        });
      }
    }

    // Player Pixel Heart starts cleanly inside center zone
    this.player = this.physics.add
      .image(
        this.arenaX + this.arenaW / 2 + spawnOffsetX,
        this.arenaY + this.arenaH / 2,
        localTexture
      )
      .setScale(0.72)
      .setDepth(20)
      .setAlpha(this.eliminated ? 0.25 : 1);

    if (this.isCoop && localParticipant) {
      const localAvatarKey = ensureParticipantAvatarTexture(
        this,
        localParticipant.user_id,
        localParticipant.username,
        localParticipant.avatar_url
      );
      this.localAvatar = this.add
        .image(this.player.x, this.player.y - 30, localAvatarKey)
        .setScale(0.95)
        .setDepth(21)
        .setAlpha(this.eliminated ? 0.35 : 1);

      this.localLabel = this.add
        .text(this.player.x, this.player.y - 18, `${localParticipant.username}`, {
          fontFamily: '"IBM Plex Mono", monospace',
          fontSize: '9px',
          color: this.eliminated ? '#64646d' : '#f4f4f2',
          stroke: '#050506',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(21);

      if (localParticipant.is_leader) {
        this.localCrown = this.add
          .image(this.player.x, this.player.y - 41, 'pixel-crown')
          .setScale(0.9)
          .setDepth(22)
          .setAlpha(this.eliminated ? 0.45 : 1);
      }
    }

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setCollideWorldBounds(true);
    body.setCircle(9, 7, 7);

    this.projectiles = this.physics.add.group({ runChildUpdate: false });

    this.physics.add.overlap(
      this.player,
      this.projectiles,
      (_playerObj, projObj) => {
        this.handlePlayerHit(projObj as Phaser.GameObjects.GameObject);
      },
      undefined,
      this
    );

    if (this.input?.keyboard) {
      this.arrowKeys = this.input.keyboard.createCursorKeys();
      this.setupCustomKeys();
    }

    this.sceneCreated = true;
    this.emitTelemetry(true);
  }

  private setHandPose(side: 'left' | 'right' | 'both', pose: 'idle' | 'telegraph' | 'cast'): void {
    if (side === 'left' || side === 'both') {
      this.leftHand.setTexture(`boss-hand-left-${pose}`);
    }
    if (side === 'right' || side === 'both') {
      this.rightHand.setTexture(`boss-hand-right-${pose}`);
    }
  }

  private setupCustomKeys(): void {
    if (!this.input?.keyboard) return;
    for (const k of this.customAddedKeys) {
      this.input.keyboard.removeKey(k, true);
    }
    this.customAddedKeys = [];

    const kb = this.hooks.keyBindings;
    const mapCode = (code: string): number => {
      let upper = code.toUpperCase();
      if (upper.startsWith('KEY')) upper = upper.slice(3);
      else if (upper.startsWith('DIGIT')) upper = upper.slice(5);
      else if (upper.startsWith('ARROW')) upper = upper.slice(5);
      const codes = Phaser.Input.Keyboard.KeyCodes as unknown as Record<string, number>;
      return codes[upper] ?? Phaser.Input.Keyboard.KeyCodes.W;
    };

    const register = (code: number): Phaser.Input.Keyboard.Key => {
      const key = this.input.keyboard!.addKey(code, false);
      this.customAddedKeys.push(key);
      return key;
    };

    this.keyMap = {
      up: register(mapCode(kb.up)),
      down: register(mapCode(kb.down)),
      left: register(mapCode(kb.left)),
      right: register(mapCode(kb.right)),
      w: register(Phaser.Input.Keyboard.KeyCodes.W),
      a: register(Phaser.Input.Keyboard.KeyCodes.A),
      s: register(Phaser.Input.Keyboard.KeyCodes.S),
      d: register(Phaser.Input.Keyboard.KeyCodes.D),
    };
  }

  public applyRemoteHeartPosition(
    userId: string,
    x: number,
    y: number,
    hp: number,
    alive: boolean
  ): void {
    if (!this.sceneCreated || this.ended) return;
    const actor = this.remoteHearts.get(userId);
    if (!actor) return;
    actor.targetX = Phaser.Math.Clamp(x, this.arenaX + 12, this.arenaX + this.arenaW - 12);
    actor.targetY = Phaser.Math.Clamp(y, this.arenaY + 12, this.arenaY + this.arenaH - 12);
    actor.hp = hp;
    actor.alive = alive;
    actor.sprite.setAlpha(alive ? 0.92 : 0.22);
    actor.label.setColor(alive ? '#d4d4dc' : '#64646d');
    actor.avatar.setAlpha(alive ? 0.96 : 0.35);
    actor.crown?.setAlpha(alive ? 1 : 0.45);
  }

  public syncCoopParticipants(participants: GameSessionParticipant[]): void {
    this.hooks.config.participants = participants;
    if (!this.sceneCreated || this.ended) return;
    for (const p of participants) {
      if (p.user_id === this.hooks.config.localUserId) continue;
      const actor = this.remoteHearts.get(p.user_id);
      if (actor) {
        actor.hp = p.hp;
        actor.alive = p.alive;
        actor.sprite.setAlpha(p.alive ? 0.92 : 0.22);
        actor.label.setColor(p.alive ? '#d4d4dc' : '#64646d');
        actor.avatar.setAlpha(p.alive ? 0.96 : 0.35);
        actor.crown?.setAlpha(p.alive ? 1 : 0.45);
      }
    }
  }

  public forceTeamOutcome(
    won: boolean,
    rewardOverride?: number,
    allSurvived?: boolean,
    bonusPoints?: number,
    extras?: {
      survivalMs?: number;
      newlyUnlockedLevel?: number | null;
      coopParticipants?: GameSessionParticipant[];
    }
  ): void {
    if (this.ended) return;
    const applyExtras = (res: BattleResult): BattleResult => {
      if (rewardOverride !== undefined) res.rewardPoints = rewardOverride;
      if (allSurvived !== undefined) res.allSurvived = allSurvived;
      if (bonusPoints !== undefined) res.bonusPoints = bonusPoints;
      if (extras?.survivalMs !== undefined) res.survivalMs = extras.survivalMs;
      if (extras?.newlyUnlockedLevel !== undefined) res.newlyUnlockedLevel = extras.newlyUnlockedLevel;
      if (extras?.coopParticipants) res.coopParticipants = extras.coopParticipants;
      return res;
    };

    if (!this.sceneCreated) {
      this.ended = true;
      this.hooks.onBattleComplete(applyExtras(this.buildResult(won)));
      return;
    }
    if (won) {
      this.ended = true;
      this.clearAllCombatTimersAndBullets();
      soundEngine.playVictory();
      this.time.delayedCall(450, () => {
        this.hooks.onBattleComplete(applyExtras(this.buildResult(true)));
      });
    } else {
      this.ended = true;
      this.clearAllCombatTimersAndBullets();
      soundEngine.playDefeat();
      const body = this.player.body as Phaser.Physics.Arcade.Body;
      body.setVelocity(0, 0);
      this.player.setAlpha(0.35);
      this.drawArenaBorder(0xc82832);
      this.currentAttackLabel = 'NÚCLEO QUEBRADO';
      this.bossStateText = 'El equipo ha sido derrotado.';
      this.emitTelemetry(true);
      this.time.delayedCall(500, () => {
        this.hooks.onBattleComplete(applyExtras(this.buildResult(false)));
      });
    }
  }

  private drawArenaBorder(color: number): void {
    this.arenaBorder.clear();
    this.arenaBorder.lineStyle(2, color, 1);
    this.arenaBorder.strokeRect(this.arenaX, this.arenaY, this.arenaW, this.arenaH);
    // Crisp 4px corner pixel anchors
    this.arenaBorder.fillStyle(color, 1);
    const s = 4;
    this.arenaBorder.fillRect(this.arenaX - 2, this.arenaY - 2, s, s);
    this.arenaBorder.fillRect(this.arenaX + this.arenaW - 2, this.arenaY - 2, s, s);
    this.arenaBorder.fillRect(this.arenaX - 2, this.arenaY + this.arenaH - 2, s, s);
    this.arenaBorder.fillRect(this.arenaX + this.arenaW - 2, this.arenaY + this.arenaH - 2, s, s);
  }

  public update(_time: number, delta: number): void {
    if (this.ended) return;

    const dt = Math.min(delta, 50);
    this.elapsedMs += dt;
    if (!this.eliminated) {
      this.playerSurvivalMs = Math.min(
        this.hooks.config.difficulty.durationMs,
        Math.round(this.elapsedMs)
      );
    }

    this.updatePlayerMovement();
    this.updateRemoteHearts();
    this.updateProjectiles(dt);

    if (this.localLabel) {
      this.localLabel.setPosition(this.player.x, this.player.y - 18);
    }
    if (this.localAvatar) {
      this.localAvatar.setPosition(this.player.x, this.player.y - 30);
    }
    if (this.localCrown) {
      this.localCrown.setPosition(this.player.x, this.player.y - 41);
    }

    if (this.isCoop && this.elapsedMs - this.lastPosBroadcastAt >= 45) {
      this.lastPosBroadcastAt = this.elapsedMs;
      this.hooks.onCoopHeartMove?.(this.player.x, this.player.y, this.hp, !this.eliminated);
    }

    if (this.isCoop && !this.eliminated && this.elapsedMs - this.lastStateSyncAt >= 2600) {
      this.lastStateSyncAt = this.elapsedMs;
      this.hooks.onCoopStateChange?.(this.hp, true, this.playerSurvivalMs, this.attacksDodged);
    }

    if (this.elapsedMs >= this.hooks.config.difficulty.durationMs) {
      this.triggerVictory();
      return;
    }

    if (this.elapsedMs >= this.nextAttackAt) {
      this.launchNextAttackWave();
    }

    if (!this.eliminated) {
      if (this.elapsedMs < this.invulnerableUntil) {
        this.player.setAlpha(Math.floor(this.elapsedMs / 75) % 2 === 0 ? 0.3 : 1);
      } else if (this.player.alpha !== 1) {
        this.player.setAlpha(1);
      }
    }

    if (this.elapsedMs - this.lastTelemetryAt > 65) {
      this.emitTelemetry(false);
    }
  }

  private updateRemoteHearts(): void {
    for (const actor of this.remoteHearts.values()) {
      actor.sprite.x = Phaser.Math.Linear(actor.sprite.x, actor.targetX, 0.36);
      actor.sprite.y = Phaser.Math.Linear(actor.sprite.y, actor.targetY, 0.36);
      actor.label.setPosition(actor.sprite.x, actor.sprite.y - 18);
      actor.avatar.setPosition(actor.sprite.x, actor.sprite.y - 30);
      actor.crown?.setPosition(actor.sprite.x, actor.sprite.y - 41);
    }
  }

  private updatePlayerMovement(): void {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (this.eliminated) {
      body.setVelocity(0, 0);
      return;
    }
    const speed = 215;

    let vx = 0;
    let vy = 0;

    if (this.arrowKeys?.left?.isDown || this.keyMap.left?.isDown || this.keyMap.a?.isDown) vx -= 1;
    if (this.arrowKeys?.right?.isDown || this.keyMap.right?.isDown || this.keyMap.d?.isDown) vx += 1;
    if (this.arrowKeys?.up?.isDown || this.keyMap.up?.isDown || this.keyMap.w?.isDown) vy -= 1;
    if (this.arrowKeys?.down?.isDown || this.keyMap.down?.isDown || this.keyMap.s?.isDown) vy += 1;

    const touch = this.hooks.getTouchVector();
    if (Math.abs(touch.x) > 0.08 || Math.abs(touch.y) > 0.08) {
      vx += touch.x;
      vy += touch.y;
    }

    const len = Math.hypot(vx, vy);
    if (len > 0.01) {
      const norm = len > 1 ? 1 / len : 1;
      body.setVelocity(vx * norm * speed, vy * norm * speed);
    } else {
      body.setVelocity(0, 0);
    }
  }

  private updateProjectiles(dt: number): void {
    const sec = dt / 1000;
    const children = this.projectiles.getChildren().slice();

    for (const obj of children) {
      const meta = obj.getData('meta') as ProjectileMeta | undefined;
      if (!meta) continue;

      meta.ageMs += dt;
      if (meta.ageMs >= meta.maxAgeMs) {
        obj.destroy();
        continue;
      }

      if (meta.ax) meta.vx += meta.ax * sec;
      if (meta.ay) meta.vy += meta.ay * sec;

      const sprite = obj as Phaser.GameObjects.Image | Phaser.GameObjects.Text;
      sprite.x += meta.vx * sec;
      sprite.y += meta.vy * sec;

      if (meta.curveAmp && meta.curveFreq && meta.baseX !== undefined) {
        sprite.x = meta.baseX + Math.sin((meta.ageMs / 1000) * meta.curveFreq) * meta.curveAmp;
      }

      if (meta.spin) {
        sprite.angle += meta.spin * sec;
      }

      if (
        sprite.x < this.arenaX - 90 ||
        sprite.x > this.arenaX + this.arenaW + 90 ||
        sprite.y < this.arenaY - 90 ||
        sprite.y > this.arenaY + this.arenaH + 90
      ) {
        obj.destroy();
      }
    }
  }

  private spawnSpriteProjectile(
    x: number,
    y: number,
    texture: 'proj-shard' | 'proj-orb' | 'proj-block',
    meta: Omit<ProjectileMeta, 'ageMs'>
  ): Phaser.GameObjects.Image {
    const p = this.physics.add.image(x, y, texture).setDepth(12);
    const body = p.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setCircle(5, 2, 2);
    p.setData('meta', { ...meta, ageMs: 0 });
    this.projectiles.add(p);
    return p;
  }

  private spawnSymbolProjectile(
    x: number,
    y: number,
    symbol: string,
    color: string,
    meta: Omit<ProjectileMeta, 'ageMs'>,
    fontSize = 18
  ): Phaser.GameObjects.Text {
    const t = this.add
      .text(x, y, symbol, {
        fontFamily: '"Silkscreen", monospace',
        fontSize: `${fontSize}px`,
        color,
        stroke: '#050506',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(12);

    this.physics.add.existing(t);
    const body = t.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setCircle(7, Math.max(0, t.width / 2 - 7), Math.max(0, t.height / 2 - 7));
    t.setData('meta', { ...meta, ageMs: 0 });
    this.projectiles.add(t);
    return t;
  }

  private scheduleSafe(delayMs: number, cb: () => void): void {
    const timer = this.time.delayedCall(delayMs, () => {
      if (!this.ended) cb();
    });
    this.activeTimers.push(timer);
  }

  private launchNextAttackWave(): void {
    const { difficulty, operator } = this.hooks.config;
    const pool = difficulty.unlockedAttacks;
    const attackId = pool[this.attackWaveIndex % pool.length];
    const chosen =
      this.attackWaveIndex < pool.length
        ? attackId
        : pool[Math.floor(this.rng() * pool.length)];

    const progressRatio = Math.min(1, this.elapsedMs / Math.max(1, difficulty.durationMs));
    const activePhase = Math.min(
      difficulty.phaseCount,
      1 + Math.floor(progressRatio * difficulty.phaseCount)
    );
    const tempoFactor = 1 + (activePhase - 1) * 0.05;

    this.attackWaveIndex++;
    this.currentAttackLabel =
      activePhase > 1
        ? `${ATTACK_LABELS[chosen]} · F${activePhase}`
        : ATTACK_LABELS[chosen];
    this.nextAttackAt =
      this.elapsedMs + Math.round(difficulty.attackIntervalMs / tempoFactor) + 650;

    if (this.attackWaveIndex > 1) {
      this.attacksDodged++;
      if (this.attackWaveIndex % 2 === 0) {
        this.bossStateText =
          activePhase >= 3
            ? 'Fase crítica: las manos combinan secuencias exactas.'
            : BOSS_QUIPS[this.attackWaveIndex % BOSS_QUIPS.length];
        this.tweens.add({
          targets: [this.leftHand, this.rightHand],
          scale: 1.2,
          duration: 130,
          yoyo: true,
        });
      }
    }

    // Telegraph anticipation pose on hands before casting
    this.setHandPose('both', 'telegraph');
    soundEngine.playAttackTelegraph();

    switch (chosen) {
      case 'dedos_operador':
        this.attackDedosOperador(operator);
        break;
      case 'lluvia_cifras':
        this.attackLluviaCifras();
        break;
      case 'parentesis_cerrados':
        this.attackParentesisCerrados();
        break;
      case 'multiplicacion':
        this.attackMultiplicacion();
        break;
      case 'division':
        this.attackDivision();
        break;
      case 'raiz_cuadrada':
        this.attackRaizCuadrada();
        break;
      case 'manos_operador':
        this.attackManosOperador();
        break;
      case 'resta_vacia':
        this.attackRestaVacia();
        break;
      case 'ecuacion_fracturada':
        this.attackEcuacionFracturada();
        break;
    }

    // High-level modular combo layer: offset sparse cross-axis accent preserving dodge lanes
    if (difficulty.comboChance > 0 && this.rng() < difficulty.comboChance) {
      this.scheduleSafe(620, () => {
        this.spawnModularComboAccent(chosen);
      });
    }

    this.emitTelemetry(true);
  }

  private spawnModularComboAccent(primary: AttackId): void {
    const speed = this.hooks.config.difficulty.projectileSpeed * 0.84;
    if (primary === 'lluvia_cifras' || primary === 'division') {
      const y = this.arenaY + 52 + this.rng() * (this.arenaH - 104);
      const fromLeft = this.rng() < 0.5;
      this.spawnSpriteProjectile(
        fromLeft ? this.arenaX + 12 : this.arenaX + this.arenaW - 12,
        y,
        'proj-shard',
        {
          vx: (fromLeft ? 1 : -1) * speed,
          vy: 0,
          maxAgeMs: 3600,
        }
      );
      return;
    }

    const x1 = this.arenaX + this.arenaW * (0.22 + this.rng() * 0.18);
    const x2 = this.arenaX + this.arenaW * (0.62 + this.rng() * 0.18);
    for (const x of [x1, x2]) {
      this.spawnSymbolProjectile(
        x,
        this.arenaY + 12,
        this.rng() < 0.5 ? '×' : '∑',
        '#b8b8be',
        {
          vx: 0,
          vy: speed,
          maxAgeMs: 3600,
        },
        16
      );
    }
  }

  // ATAQUE 1: DEDOS DE OPERADOR (Monochrome white/grey symbols)
  private attackDedosOperador(operator: string): void {
    const { projectileSpeed, projectileCountMultiplier } = this.hooks.config.difficulty;
    const useLeft = this.attackWaveIndex % 2 === 0;
    const side = useLeft ? 'left' : 'right';
    const hand = useLeft ? this.leftHand : this.rightHand;
    const origX = hand.x;
    const origY = hand.y;
    const targetX = useLeft ? this.arenaX - 18 : this.arenaX + this.arenaW + 18;
    const targetY = this.arenaY + this.arenaH * 0.45;

    this.setHandPose(side, 'telegraph');
    this.tweens.add({
      targets: hand,
      x: targetX,
      y: targetY,
      angle: useLeft ? 20 : -20,
      duration: 300,
      ease: 'Cubic.easeOut',
    });

    const symbols = operator === '*' ? ['×', '·', '×'] : ['+', '-', '×', '÷'];
    const count = Math.round(5 * projectileCountMultiplier);

    this.telegraphLayer.clear();
    this.telegraphLayer.lineStyle(1.5, 0xf4f4f2, 0.55);
    this.telegraphLayer.lineBetween(
      useLeft ? this.arenaX : this.arenaX + this.arenaW,
      targetY,
      useLeft ? this.arenaX + 96 : this.arenaX + this.arenaW - 96,
      targetY
    );

    this.scheduleSafe(360, () => {
      this.telegraphLayer.clear();
      this.setHandPose(side, 'cast');
      soundEngine.playAttackCast();

      for (let i = 0; i < count; i++) {
        this.scheduleSafe(i * 115, () => {
          const angleSpread = (i - (count - 1) / 2) * 0.24 + (this.rng() - 0.5) * 0.08;
          const dirX = useLeft ? Math.cos(angleSpread) : -Math.cos(angleSpread);
          const dirY = Math.sin(angleSpread);
          const spawnX = useLeft ? this.arenaX + 10 : this.arenaX + this.arenaW - 10;
          const spawnY = targetY + (this.rng() - 0.5) * 28;
          const sym = symbols[i % symbols.length];

          this.spawnSymbolProjectile(spawnX, spawnY, sym, '#f4f4f2', {
            vx: dirX * projectileSpeed,
            vy: dirY * projectileSpeed,
            maxAgeMs: 4200,
            spin: 60,
          });
        });
      }
    });

    this.scheduleSafe(1150, () => {
      this.setHandPose('both', 'idle');
      this.tweens.add({
        targets: hand,
        x: origX,
        y: origY,
        angle: 0,
        duration: 360,
        ease: 'Cubic.easeInOut',
      });
    });
  }

  // ATAQUE 2: LLUVIA DE CIFRAS
  private attackLluviaCifras(): void {
    const { projectileSpeed, projectileCountMultiplier } = this.hooks.config.difficulty;
    const cols = 7;
    const safeCol = Math.floor(this.rng() * cols);
    const safeCol2 = (safeCol + 3) % cols;
    const stepW = (this.arenaW - 36) / (cols - 1);

    this.telegraphLayer.clear();
    this.telegraphLayer.lineStyle(1, 0x9a9aa2, 0.5);

    const dropIndices: number[] = [];
    for (let c = 0; c < cols; c++) {
      if (c === safeCol || (projectileCountMultiplier < 1.2 && c === safeCol2)) continue;
      dropIndices.push(c);
      const x = this.arenaX + 18 + c * stepW;
      this.telegraphLayer.lineBetween(x, this.arenaY + 4, x, this.arenaY + 34);
    }

    this.scheduleSafe(340, () => {
      this.telegraphLayer.clear();
      this.setHandPose('both', 'cast');
      soundEngine.playAttackCast();

      dropIndices.forEach((c, idx) => {
        this.scheduleSafe((idx % 3) * 110, () => {
          const x = this.arenaX + 18 + c * stepW + (this.rng() - 0.5) * 10;
          const digit = String(Math.floor(this.rng() * 10));
          this.spawnSymbolProjectile(x, this.arenaY + 8, digit, '#f4f4f2', {
            vx: 0,
            vy: projectileSpeed * 0.95,
            ay: 35,
            maxAgeMs: 3800,
          });
        });
      });

      this.scheduleSafe(500, () => this.setHandPose('both', 'idle'));
    });
  }

  // ATAQUE 3: PARÉNTESIS CERRADOS
  private attackParentesisCerrados(): void {
    const { projectileSpeed, projectileCountMultiplier } = this.hooks.config.difficulty;
    const pairs = Math.max(3, Math.round(4 * projectileCountMultiplier));

    this.telegraphLayer.clear();
    this.telegraphLayer.lineStyle(1.5, 0xf4f4f2, 0.55);
    this.telegraphLayer.strokeRect(this.arenaX + 6, this.arenaY + 6, 10, this.arenaH - 12);
    this.telegraphLayer.strokeRect(this.arenaX + this.arenaW - 16, this.arenaY + 6, 10, this.arenaH - 12);

    this.scheduleSafe(360, () => {
      this.telegraphLayer.clear();
      this.setHandPose('both', 'cast');
      soundEngine.playAttackCast();

      for (let i = 0; i < pairs; i++) {
        this.scheduleSafe(i * 150, () => {
          const y = this.arenaY + 36 + (i / Math.max(1, pairs - 1)) * (this.arenaH - 72);
          this.spawnSymbolProjectile(
            this.arenaX + 14,
            y,
            '(',
            '#f4f4f2',
            {
              vx: projectileSpeed * 0.85,
              vy: Math.sin(i) * 26,
              ax: -projectileSpeed * 0.42,
              maxAgeMs: 4200,
            },
            22
          );

          this.spawnSymbolProjectile(
            this.arenaX + this.arenaW - 14,
            y,
            ')',
            '#f4f4f2',
            {
              vx: -projectileSpeed * 0.85,
              vy: -Math.sin(i) * 26,
              ax: projectileSpeed * 0.42,
              maxAgeMs: 4200,
            },
            22
          );
        });
      }

      this.scheduleSafe(600, () => this.setHandPose('both', 'idle'));
    });
  }

  // ATAQUE 4: MULTIPLICACIÓN
  private attackMultiplicacion(): void {
    const { projectileSpeed, projectileCountMultiplier } = this.hooks.config.difficulty;
    const centerX = this.arenaX + this.arenaW * (0.35 + (this.attackWaveIndex % 3) * 0.15);
    const centerY = this.arenaY + this.arenaH * 0.38;
    const arms = 4;
    const perArm = projectileCountMultiplier >= 1.3 ? 2 : 1;
    const phaseAngle = (this.attackWaveIndex * 0.35) % Math.PI;

    this.telegraphLayer.clear();
    this.telegraphLayer.lineStyle(2, 0xf4f4f2, 0.7);
    this.telegraphLayer.lineBetween(centerX - 18, centerY - 18, centerX + 18, centerY + 18);
    this.telegraphLayer.lineBetween(centerX + 18, centerY - 18, centerX - 18, centerY + 18);

    this.scheduleSafe(420, () => {
      this.telegraphLayer.clear();
      this.setHandPose('both', 'cast');
      soundEngine.playAttackCast();

      for (let r = 0; r < perArm; r++) {
        this.scheduleSafe(r * 220, () => {
          const offset = r * 0.38 + phaseAngle;
          for (let a = 0; a < arms * 2; a++) {
            const ang = offset + (a * Math.PI) / arms;
            this.spawnSpriteProjectile(centerX, centerY, 'proj-orb', {
              vx: Math.cos(ang) * projectileSpeed * 0.86,
              vy: Math.sin(ang) * projectileSpeed * 0.86,
              maxAgeMs: 3900,
            });
          }
        });
      }

      this.scheduleSafe(480, () => this.setHandPose('both', 'idle'));
    });
  }

  // ATAQUE 5: DIVISIÓN
  private attackDivision(): void {
    const { projectileSpeed, projectileCountMultiplier } = this.hooks.config.difficulty;
    const midY = this.arenaY + this.arenaH / 2;

    this.telegraphLayer.clear();
    this.telegraphLayer.lineStyle(2, 0xf4f4f2, 0.75);
    this.telegraphLayer.lineBetween(this.arenaX + 8, midY, this.arenaX + this.arenaW - 8, midY);

    this.scheduleSafe(400, () => {
      this.telegraphLayer.clear();
      this.setHandPose('both', 'cast');
      soundEngine.playAttackCast();

      const dividerCount = 5;
      for (let i = 0; i < dividerCount; i++) {
        this.spawnSymbolProjectile(
          this.arenaX + 16 + i * 26,
          midY,
          '÷',
          '#b8b8be',
          {
            vx: projectileSpeed * 1.05,
            vy: 0,
            maxAgeMs: 3600,
          },
          20
        );
      }

      const volleyCount = Math.round(4 * projectileCountMultiplier);
      for (let i = 0; i < volleyCount; i++) {
        const isTop = i % 2 === 0;
        this.scheduleSafe(i * 180, () => {
          const y = isTop
            ? this.arenaY + 36 + ((i * 22) % 85)
            : midY + 34 + ((i * 22) % 85);
          const fromLeft = i % 2 === 0;
          this.spawnSpriteProjectile(
            fromLeft ? this.arenaX + 10 : this.arenaX + this.arenaW - 10,
            y,
            'proj-shard',
            {
              vx: (fromLeft ? 1 : -1) * projectileSpeed * 0.92,
              vy: 0,
              maxAgeMs: 4200,
            }
          );
        });
      }

      this.scheduleSafe(600, () => this.setHandPose('both', 'idle'));
    });
  }

  // ATAQUE 6: RAÍZ CUADRADA
  private attackRaizCuadrada(): void {
    const { projectileSpeed } = this.hooks.config.difficulty;
    const originX = this.arenaX + 52;
    const originY = this.arenaY + 46;

    const sigil = this.add
      .text(originX + 40, originY + 26, '√', {
        fontFamily: '"Silkscreen", monospace',
        fontSize: '48px',
        color: '#f4f4f2',
      })
      .setOrigin(0.5)
      .setAlpha(0.2);

    this.tweens.add({
      targets: sigil,
      alpha: 0.95,
      scale: 1.12,
      duration: 360,
      yoyo: true,
    });

    this.scheduleSafe(440, () => {
      sigil.destroy();
      this.setHandPose('both', 'cast');
      soundEngine.playAttackCast();

      const pts = [
        { x: originX, y: originY + 32 },
        { x: originX + 24, y: originY + 56 },
        { x: originX + 54, y: originY + 12 },
        { x: originX + 120, y: originY + 12 },
        { x: originX + 190, y: originY + 12 },
        { x: originX + 260, y: originY + 12 },
      ];

      pts.forEach((pt, idx) => {
        this.scheduleSafe(idx * 95, () => {
          const targetX = this.isCoop
            ? this.arenaX + this.arenaW * (0.28 + this.rng() * 0.44)
            : this.player.x;
          const targetY = this.isCoop
            ? this.arenaY + this.arenaH * (0.38 + this.rng() * 0.36)
            : this.player.y;
          const angleToTarget = Phaser.Math.Angle.Between(pt.x, pt.y, targetX, targetY);
          this.spawnSpriteProjectile(pt.x, pt.y, 'proj-orb', {
            vx: Math.cos(angleToTarget) * projectileSpeed * 0.95,
            vy: Math.sin(angleToTarget) * projectileSpeed * 0.95,
            maxAgeMs: 3800,
          });
        });
      });

      this.scheduleSafe(580, () => this.setHandPose('both', 'idle'));
    });
  }

  // ATAQUE 7: MANOS DEL OPERADOR
  private attackManosOperador(): void {
    const { projectileSpeed } = this.hooks.config.difficulty;
    const origLX = this.leftHand.x;
    const origLY = this.leftHand.y;
    const origRX = this.rightHand.x;
    const origRY = this.rightHand.y;

    const laneY1 = this.arenaY + 62;
    const laneY2 = this.arenaY + this.arenaH - 62;

    this.telegraphLayer.clear();
    this.telegraphLayer.lineStyle(1.5, 0xf4f4f2, 0.55);
    this.telegraphLayer.lineBetween(this.arenaX, laneY1, this.arenaX + this.arenaW, laneY1);
    this.telegraphLayer.lineBetween(this.arenaX, laneY2, this.arenaX + this.arenaW, laneY2);

    this.setHandPose('both', 'telegraph');
    this.tweens.add({
      targets: this.leftHand,
      x: this.arenaX + 16,
      y: laneY1,
      duration: 340,
      ease: 'Cubic.easeOut',
    });
    this.tweens.add({
      targets: this.rightHand,
      x: this.arenaX + this.arenaW - 16,
      y: laneY2,
      duration: 340,
      ease: 'Cubic.easeOut',
    });

    this.scheduleSafe(420, () => {
      this.telegraphLayer.clear();
      this.setHandPose('both', 'cast');
      soundEngine.playAttackCast();

      for (let i = 0; i < 4; i++) {
        this.scheduleSafe(i * 150, () => {
          this.spawnSpriteProjectile(this.arenaX + 20, laneY1, 'proj-shard', {
            vx: projectileSpeed * 1.1,
            vy: (i % 2 === 0 ? 1 : -1) * 28,
            maxAgeMs: 3600,
          });
          this.spawnSpriteProjectile(this.arenaX + this.arenaW - 20, laneY2, 'proj-shard', {
            vx: -projectileSpeed * 1.1,
            vy: (i % 2 === 0 ? -1 : 1) * 28,
            maxAgeMs: 3600,
          });
        });
      }
    });

    this.scheduleSafe(1200, () => {
      this.setHandPose('both', 'idle');
      this.tweens.add({
        targets: this.leftHand,
        x: origLX,
        y: origLY,
        duration: 420,
        ease: 'Cubic.easeInOut',
      });
      this.tweens.add({
        targets: this.rightHand,
        x: origRX,
        y: origRY,
        duration: 420,
        ease: 'Cubic.easeInOut',
      });
    });
  }

  // ATAQUE 8: SUSTRACCIÓN VACÍA (Monochrome grey corridor compression)
  private attackRestaVacia(): void {
    const { projectileSpeed } = this.hooks.config.difficulty;

    this.telegraphLayer.clear();
    this.telegraphLayer.fillStyle(0x2a2a30, 0.45);
    this.telegraphLayer.fillRect(this.arenaX + 6, this.arenaY + 6, 76, this.arenaH - 12);
    this.telegraphLayer.fillRect(
      this.arenaX + this.arenaW - 82,
      this.arenaY + 6,
      76,
      this.arenaH - 12
    );

    this.scheduleSafe(450, () => {
      this.telegraphLayer.clear();
      this.setHandPose('both', 'cast');
      soundEngine.playAttackCast();

      for (let row = 0; row < 5; row++) {
        const y = this.arenaY + 34 + row * 56;
        this.spawnSpriteProjectile(this.arenaX + 38, y, 'proj-block', {
          vx: 0,
          vy: (row % 2 === 0 ? 1 : -1) * projectileSpeed * 0.45,
          maxAgeMs: 2600,
        });
        this.spawnSpriteProjectile(this.arenaX + this.arenaW - 38, y, 'proj-block', {
          vx: 0,
          vy: (row % 2 === 0 ? -1 : 1) * projectileSpeed * 0.45,
          maxAgeMs: 2600,
        });
      }

      this.scheduleSafe(520, () => this.setHandPose('both', 'idle'));
    });
  }

  // ATAQUE 9: ECUACIÓN FRACTURADA
  private attackEcuacionFracturada(): void {
    const { projectileSpeed } = this.hooks.config.difficulty;
    const cx = this.arenaX + this.arenaW / 2;
    const cy = this.arenaY + this.arenaH / 2;
    const radius = 112;
    const nodes = 8;
    const gapIndex = this.attackWaveIndex % nodes;

    this.telegraphLayer.clear();
    this.telegraphLayer.lineStyle(1, 0x9a9aa2, 0.65);
    this.telegraphLayer.strokeCircle(cx, cy, radius);

    this.scheduleSafe(460, () => {
      this.telegraphLayer.clear();
      this.setHandPose('both', 'cast');
      soundEngine.playAttackCast();

      for (let i = 0; i < nodes; i++) {
        if (i === gapIndex || i === (gapIndex + 1) % nodes) continue;
        const ang = (i / nodes) * Math.PI * 2;
        const x = cx + Math.cos(ang) * radius;
        const y = cy + Math.sin(ang) * radius;
        this.spawnSymbolProjectile(
          x,
          y,
          i % 2 === 0 ? '∑' : 'Δ',
          '#f4f4f2',
          {
            vx: -Math.cos(ang) * projectileSpeed * 0.72,
            vy: -Math.sin(ang) * projectileSpeed * 0.72,
            maxAgeMs: 3400,
          },
          18
        );
      }

      this.scheduleSafe(500, () => this.setHandPose('both', 'idle'));
    });
  }

  private handlePlayerHit(projObj: Phaser.GameObjects.GameObject): void {
    if (this.ended || this.eliminated) return;
    if (this.elapsedMs < this.invulnerableUntil) return;

    projObj.destroy();

    this.hp = Math.max(0, this.hp - 4);
    this.invulnerableUntil = this.elapsedMs + 950;
    soundEngine.playPlayerHit();

    // Red impact sparks strictly for heart damage
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const spark = this.add.image(this.player.x, this.player.y, 'pixel-spark').setDepth(25);
      spark.setTint(i % 2 === 0 ? 0xc82832 : 0xf4f4f2);
      this.tweens.add({
        targets: spark,
        x: this.player.x + Math.cos(ang) * 24,
        y: this.player.y + Math.sin(ang) * 24,
        alpha: 0,
        duration: 260,
        onComplete: () => spark.destroy(),
      });
    }

    // Brief crimson border pulse on hit, then back to crisp white
    this.drawArenaBorder(0xc82832);
    this.time.delayedCall(160, () => {
      if (!this.ended) this.drawArenaBorder(0xf4f4f2);
    });

    if (this.hooks.screenShakeEnabled && !this.hooks.reduceMotion) {
      this.cameras.main.shake(130, 0.007);
    }

    if (!this.eliminated) {
      this.playerSurvivalMs = Math.min(
        this.hooks.config.difficulty.durationMs,
        Math.round(this.elapsedMs)
      );
    }

    const alive = this.hp > 0;
    if (!alive && !this.eliminated) {
      this.playerDodgedAtElim = this.attacksDodged;
    }

    this.bossStateText = alive
      ? 'Impacto registrado en el núcleo.'
      : this.isCoop
      ? 'Núcleo fracturado — observando al equipo.'
      : 'Impacto registrado en el núcleo.';

    if (this.isCoop) {
      this.hooks.onCoopHeartMove?.(this.player.x, this.player.y, this.hp, alive);
      this.hooks.onCoopStateChange?.(
        this.hp,
        alive,
        this.playerSurvivalMs,
        alive ? this.attacksDodged : this.playerDodgedAtElim
      );
    }

    this.emitTelemetry(true);

    if (!alive) {
      if (this.isCoop) {
        const anyTeammateAlive = Array.from(this.remoteHearts.values()).some((a) => a.alive);
        if (anyTeammateAlive) {
          this.eliminated = true;
          const body = this.player.body as Phaser.Physics.Arcade.Body;
          body.setVelocity(0, 0);
          this.player.setAlpha(0.25);
          if (this.localLabel) this.localLabel.setColor('#64646d');
          this.localAvatar?.setAlpha(0.35);
          this.localCrown?.setAlpha(0.45);
          return;
        }
      }
      this.triggerDefeat();
    }
  }

  private clearAllCombatTimersAndBullets(): void {
    for (const t of this.activeTimers) {
      t.remove(false);
    }
    this.activeTimers = [];
    this.telegraphLayer.clear();
    this.projectiles.clear(true, true);
  }

  private triggerVictory(): void {
    if (this.ended) return;
    this.ended = true;
    this.clearAllCombatTimersAndBullets();
    soundEngine.playVictory();

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);

    this.tweens.add({
      targets: this.player,
      x: this.arenaX + this.arenaW / 2,
      y: this.arenaY + this.arenaH / 2,
      scale: 0.9,
      duration: 480,
      ease: 'Cubic.easeOut',
    });

    this.tweens.add({
      targets: [this.leftHand, this.rightHand, this.bossCoreText],
      y: '-=26',
      alpha: 0,
      scale: 0.78,
      duration: 640,
      ease: 'Cubic.easeIn',
    });

    for (let i = 0; i < 14; i++) {
      const targetHand = i % 2 === 0 ? this.leftHand : this.rightHand;
      const spark = this.add.image(targetHand.x, targetHand.y, 'pixel-spark').setTint(0xf4f4f2);
      this.tweens.add({
        targets: spark,
        x: targetHand.x + (Math.random() - 0.5) * 85,
        y: targetHand.y - 26 - Math.random() * 42,
        alpha: 0,
        duration: 700,
        onComplete: () => spark.destroy(),
      });
    }

    this.currentAttackLabel = 'ECUACIÓN RESUELTA';
    this.bossStateText = 'LA MANO DEL RESULTADO se disipa en silencio.';
    this.emitTelemetry(true);

    this.time.delayedCall(740, () => {
      this.hooks.onBattleComplete(this.buildResult(true));
    });
  }

  private triggerDefeat(): void {
    if (this.ended) return;
    this.ended = true;
    this.clearAllCombatTimersAndBullets();
    soundEngine.playDefeat();

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    this.player.setAlpha(0.45);

    this.drawArenaBorder(0xc82832);
    this.currentAttackLabel = 'NÚCLEO QUEBRADO';
    this.bossStateText = 'El resultado te ha superado.';
    this.emitTelemetry(true);

    this.time.delayedCall(660, () => {
      this.hooks.onBattleComplete(this.buildResult(false));
    });
  }

  private buildResult(won: boolean): BattleResult {
    const { config } = this.hooks;
    const diff = config.difficulty.level;
    const durationMs = config.difficulty.durationMs;
    const survivalMs =
      this.isCoop && this.eliminated
        ? this.playerSurvivalMs
        : won
        ? durationMs
        : Math.min(durationMs, Math.round(this.elapsedMs));
    const effectiveDodged =
      this.isCoop && this.eliminated ? this.playerDodgedAtElim : this.attacksDodged;
    const aliveAtEnd = won && !this.eliminated && this.hp > 0;

    const preview = computeIndividualRewardPreview({
      difficultyLevel: diff,
      durationMs,
      survivalMs,
      alive: aliveAtEnd,
      teamWon: won,
      allSurvived: false,
      hpRemaining: aliveAtEnd ? this.hp : 0,
      attacksDodged: effectiveDodged,
      streak: config.streakAtStart,
    });

    return {
      won,
      expression: config.expression,
      formattedResult: config.formattedResult,
      resultValue: config.resultValue,
      operator: config.operator,
      difficultyLevel: diff,
      rankTitle: config.difficulty.rankTitle,
      survivalMs,
      hpRemaining: aliveAtEnd ? this.hp : 0,
      maxHp: this.maxHp,
      attacksDodged: effectiveDodged,
      rewardPoints: preview.rewardPoints,
      phaseReached: preview.phaseReached,
      phaseProgress: preview.phaseProgress,
    };
  }

  private emitTelemetry(force: boolean): void {
    if (!force && this.elapsedMs - this.lastTelemetryAt < 65) return;
    this.lastTelemetryAt = this.elapsedMs;
    this.hooks.onTelemetry({
      hp: this.hp,
      maxHp: this.maxHp,
      elapsedMs: this.elapsedMs,
      durationMs: this.hooks.config.difficulty.durationMs,
      attacksDodged: this.attacksDodged,
      currentAttackLabel: this.currentAttackLabel,
      bossStateText: this.bossStateText,
    });
  }
}
