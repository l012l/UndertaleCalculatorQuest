import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  applyCalculatorKey,
  evaluateExpression,
  toDisplayExpression,
} from '../calculator/mathEngine';
import { buildDifficultyProfile } from '../game/difficulty';
import { soundEngine } from '../audio/soundEngine';
import type { BattleConfig, LevelLockedNotice } from '../types/game';

interface CalculatorChassisProps {
  expression: string;
  resultPreview: string | null;
  errorText: string | null;
  difficultyLabel: string | null;
  isLockedDifficulty?: boolean;
  isHighMagnitude?: boolean;
  interactive: boolean;
  editKeysDisabled?: boolean;
  activeKey: string | null;
  distorting?: boolean;
  resultAnimated?: boolean;
  onButtonPress: (key: string) => void;
}

const KEY_ROWS: Array<Array<{ id: string; label: string; kind: 'num' | 'op' | 'fn' | 'eq' }>> = [
  [
    { id: 'C', label: 'C', kind: 'fn' },
    { id: 'DEL', label: '⌫', kind: 'fn' },
    { id: '%', label: '%', kind: 'fn' },
    { id: '/', label: '÷', kind: 'op' },
  ],
  [
    { id: '7', label: '7', kind: 'num' },
    { id: '8', label: '8', kind: 'num' },
    { id: '9', label: '9', kind: 'num' },
    { id: '*', label: '×', kind: 'op' },
  ],
  [
    { id: '4', label: '4', kind: 'num' },
    { id: '5', label: '5', kind: 'num' },
    { id: '6', label: '6', kind: 'num' },
    { id: '-', label: '-', kind: 'op' },
  ],
  [
    { id: '1', label: '1', kind: 'num' },
    { id: '2', label: '2', kind: 'num' },
    { id: '3', label: '3', kind: 'num' },
    { id: '+', label: '+', kind: 'op' },
  ],
  [
    { id: 'SIGN', label: '+/-', kind: 'fn' },
    { id: '0', label: '0', kind: 'num' },
    { id: '.', label: '.', kind: 'num' },
    { id: '=', label: '=', kind: 'eq' },
  ],
];

export const CalculatorChassis: React.FC<CalculatorChassisProps> = ({
  expression,
  resultPreview,
  errorText,
  difficultyLabel,
  isLockedDifficulty = false,
  isHighMagnitude = false,
  interactive,
  editKeysDisabled = false,
  activeKey,
  distorting = false,
  resultAnimated = false,
  onButtonPress,
}) => {
  const displayExpr = toDisplayExpression(expression) || '0';
  const mainLine = resultPreview !== null ? resultPreview : displayExpr;

  return (
    <div className="relative w-[314px] sm:w-[356px] select-none bg-[#101013] border border-[#3a3a43] shadow-[inset_0_0_0_1px_#1d1d22,0_24px_54px_rgba(0,0,0,0.88)] p-4 sm:p-5">
      {/* Crisp Monochrome Pixel Corner Brackets */}
      <span className="absolute top-1.5 left-1.5 w-1.5 h-1.5 bg-[#f4f4f2]" aria-hidden="true" />
      <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-[#f4f4f2]" aria-hidden="true" />
      <span className="absolute bottom-1.5 left-1.5 w-1.5 h-1.5 bg-[#f4f4f2]" aria-hidden="true" />
      <span className="absolute bottom-1.5 right-1.5 w-1.5 h-1.5 bg-[#f4f4f2]" aria-hidden="true" />

      {/* Ultra-fine center fracture seam hint */}
      <div
        className="pointer-events-none absolute inset-y-3 left-1/2 -translate-x-1/2 w-[1px] bg-[#ffffff]/[0.05]"
        aria-hidden="true"
      />

      {/* Device Top Nameplate */}
      <div className="flex items-center justify-between mb-3 px-0.5">
        <div className="flex items-center gap-2">
          <span
            className={`w-1.5 h-1.5 transition-colors duration-200 ${
              isHighMagnitude ? 'bg-[#f4f4f2] scale-125' : 'bg-[#6e6e76]'
            }`}
          />
          <span className="font-display text-[10px] tracking-[0.22em] text-[#9a9aa2]">
            CALC-IX
          </span>
        </div>
        <span className="font-display text-[9px] tracking-[0.18em] text-[#5e5e66]">
          FRACTURE UNIT
        </span>
      </div>

      {/* Recessed Obsidian Display */}
      <div
        className={`relative mb-4 px-3.5 py-3 bg-[#060608] border transition-colors duration-150 ${
          errorText
            ? 'border-[#c82832]'
            : isHighMagnitude || resultPreview !== null
            ? 'border-[#f4f4f2]'
            : 'border-[#2b2b32]'
        } shadow-[inset_0_3px_10px_rgba(0,0,0,0.85)] overflow-hidden`}
      >
        <div className="flex items-center justify-between text-[11px] font-mono-rpg text-[#6b6b74] min-h-[16px] mb-1.5">
          <span className="truncate">
            {resultPreview !== null ? `${displayExpr} =` : 'ENTRADA'}
          </span>
          {difficultyLabel && !errorText && (
            <span
              data-testid="calc-difficulty-badge"
              className={`text-[10px] font-display shrink-0 ml-2 px-1.5 py-0.5 border ${
                isLockedDifficulty
                  ? 'border-[#c82832] text-[#c82832] bg-[#160a0c]'
                  : isHighMagnitude
                  ? 'border-[#f4f4f2] text-[#f4f4f2]'
                  : 'border-[#33333b] text-[#9a9aa2]'
              }`}
            >
              {isLockedDifficulty ? `BLOQ · ${difficultyLabel}` : difficultyLabel}
            </span>
          )}
        </div>

        <div
          data-testid="calculator-display"
          className={`text-right font-mono-rpg tabular-nums text-2xl sm:text-[28px] font-semibold leading-tight tracking-tight overflow-x-auto whitespace-nowrap ${
            errorText
              ? 'text-[#c82832] text-xs sm:text-sm py-2 font-normal'
              : resultPreview !== null
              ? 'text-[#ffffff]'
              : 'text-[#e8e8e4]'
          } ${resultAnimated ? 'animate-result-pop' : ''} ${
            distorting ? 'animate-display-glitch' : ''
          }`}
        >
          {errorText ?? mainLine}
        </div>
      </div>

      {/* Fine Horizontal Hairline Divider */}
      <div className="h-[1px] w-full bg-[#24242a] mb-3.5" />

      {/* Tactical Monochrome Key Matrix */}
      <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
        {KEY_ROWS.flat().map((btn) => {
          const isPressed = activeKey === btn.id;
          const btnDisabled = !interactive || (editKeysDisabled && btn.id !== '=');

          const baseStyle =
            btn.kind === 'eq'
              ? 'bg-[#1c1c21] border-[#d8d8d4] text-[#ffffff] hover:bg-[#2a2a31] hover:border-[#ffffff]'
              : btn.kind === 'op'
              ? 'bg-[#16161a] border-[#42424b] text-[#f4f4f2] hover:bg-[#222228] hover:border-[#f4f4f2]'
              : btn.kind === 'fn'
              ? 'bg-[#121216] border-[#2c2c33] text-[#9a9aa2] hover:bg-[#1c1c22] hover:border-[#7a7a84] hover:text-[#f4f4f2]'
              : 'bg-[#18181c] border-[#32323a] text-[#f4f4f2] hover:bg-[#232329] hover:border-[#b8b8c0]';

          return (
            <button
              key={btn.id}
              type="button"
              disabled={btnDisabled}
              onClick={() => !btnDisabled && onButtonPress(btn.id)}
              data-calc-key={btn.id}
              aria-label={btn.id === '=' ? 'Igual, iniciar combate' : btn.label}
              className={`group relative h-12 sm:h-[52px] font-mono-rpg text-base sm:text-lg font-medium border transition-all duration-100 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${baseStyle} ${
                isPressed
                  ? 'translate-y-[2px] brightness-125 border-[#ffffff] shadow-[inset_0_2px_5px_rgba(0,0,0,0.75)]'
                  : 'shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_3px_0_#060608] hover:-translate-y-[1px] active:translate-y-[2px] active:shadow-[inset_0_2px_5px_rgba(0,0,0,0.75)]'
              }`}
            >
              {/* Special refined double-frame signature exclusively on '=' (monochrome, same size) */}
              {btn.kind === 'eq' && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-[3px] border border-[#ffffff]/35 group-hover:border-[#ffffff]/80 transition-colors"
                />
              )}
              <span className="relative z-10">{btn.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface SharedCalculatorModeProps {
  editorUsername: string | null;
  isOwnTurn: boolean;
  lockedByOther: boolean;
  isLeader: boolean;
  externalError: string | null;
  activeKeyOverride: string | null;
  onKeyPress: (key: string) => void;
  onReleaseTurn: () => void;
}

interface CalculatorControllerProps {
  winStreak: number;
  totalVictories?: number;
  maxUnlockedLevel?: number;
  teamMaxUnlockedLevel?: number;
  teamLimitingUsername?: string | null;
  externalLockedNotice?: LevelLockedNotice | null;
  disabled: boolean;
  externalExpression?: string;
  externalResult?: string | null;
  sharedMode?: SharedCalculatorModeProps;
  onTriggerFracture: (config: BattleConfig, rawExpression: string) => void;
}

export const CalculatorController: React.FC<CalculatorControllerProps> = ({
  winStreak,
  totalVictories = 0,
  maxUnlockedLevel = 1,
  teamMaxUnlockedLevel,
  teamLimitingUsername,
  externalLockedNotice = null,
  disabled,
  externalExpression,
  externalResult,
  sharedMode,
  onTriggerFracture,
}) => {
  const [localExpression, setLocalExpression] = useState(externalExpression ?? '');
  const [localResultPreview, setLocalResultPreview] = useState<string | null>(
    externalResult ?? null
  );
  const [localErrorText, setLocalErrorText] = useState<string | null>(null);
  const [localLockedNotice, setLocalLockedNotice] = useState<LevelLockedNotice | null>(null);
  const [localActiveKey, setLocalActiveKey] = useState<string | null>(null);

  const expression = sharedMode ? (externalExpression ?? '') : localExpression;
  const resultPreview = sharedMode ? (externalResult ?? null) : localResultPreview;
  const errorText = sharedMode ? sharedMode.externalError : localErrorText;
  const activeKey = sharedMode?.activeKeyOverride ?? localActiveKey;
  const lockedNotice = sharedMode ? externalLockedNotice : (externalLockedNotice ?? localLockedNotice);
  const effectiveMaxLevel = sharedMode
    ? (teamMaxUnlockedLevel ?? maxUnlockedLevel)
    : maxUnlockedLevel;

  useEffect(() => {
    if (!sharedMode && externalExpression !== undefined) {
      setLocalExpression(externalExpression);
    }
    if (!sharedMode && externalResult !== undefined) {
      setLocalResultPreview(externalResult);
    }
  }, [sharedMode, externalExpression, externalResult]);

  const liveDifficultyInfo = useMemo(() => {
    if (!expression.trim()) return null;
    const evalRes = evaluateExpression(expression);
    if (!evalRes.ok) return null;
    const profile = buildDifficultyProfile(
      evalRes.value,
      evalRes.primaryOperator,
      winStreak,
      totalVictories
    );
    return {
      label: `NV.${profile.level}`,
      isHigh: profile.level >= 101,
      isLocked: profile.level > effectiveMaxLevel,
    };
  }, [expression, winStreak, totalVictories, effectiveMaxLevel]);

  const flashKey = (keyId: string) => {
    setLocalActiveKey(keyId);
    window.setTimeout(() => {
      setLocalActiveKey((prev) => (prev === keyId ? null : prev));
    }, 110);
  };

  const handlePress = useCallback(
    (key: string) => {
      if (disabled) return;
      soundEngine.unlock();

      if (sharedMode) {
        if (key !== '=' && sharedMode.lockedByOther) {
          soundEngine.playErrorBeep();
          return;
        }
        sharedMode.onKeyPress(key);
        return;
      }

      flashKey(key);
      setLocalErrorText(null);
      setLocalLockedNotice(null);

      if (key === '=') {
        const res = evaluateExpression(localExpression || '0');
        if (!res.ok) {
          soundEngine.playErrorBeep();
          setLocalErrorText(res.message);
          return;
        }

        const battleConfig = buildDifficultyProfile(
          res.value,
          res.primaryOperator,
          winStreak,
          totalVictories
        );

        if (battleConfig.level > maxUnlockedLevel) {
          soundEngine.playErrorBeep();
          setLocalResultPreview(res.formatted);
          setLocalLockedNotice({
            attemptedLevel: battleConfig.level,
            maxUnlockedLevel,
          });
          return;
        }

        soundEngine.playEqualsResult();
        setLocalResultPreview(res.formatted);

        const config: BattleConfig = {
          expression: res.normalizedExpression,
          formattedResult: res.formatted,
          resultValue: res.value,
          operator: res.primaryOperator,
          difficulty: battleConfig,
          maxHp: 20,
          streakAtStart: winStreak,
        };
        onTriggerFracture(config, localExpression || '0');
        return;
      }

      const isOp = key === '+' || key === '-' || key === '*' || key === '/';
      if (isOp) {
        soundEngine.playOperatorPress();
      } else {
        soundEngine.playKeyPress();
      }

      const next = applyCalculatorKey(localExpression, localResultPreview, key);
      setLocalExpression(next.expression);
      setLocalResultPreview(next.resultPreview);
    },
    [
      disabled,
      sharedMode,
      localExpression,
      localResultPreview,
      winStreak,
      totalVictories,
      maxUnlockedLevel,
      onTriggerFracture,
    ]
  );

  useEffect(() => {
    if (disabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handlePress(e.key);
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/' || e.key === '.' || e.key === '%') {
        e.preventDefault();
        handlePress(e.key);
      } else if (e.key === 'x' || e.key === 'X') {
        e.preventDefault();
        handlePress('*');
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        handlePress('=');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handlePress('DEL');
      } else if (e.key === 'Escape' || e.key === 'Delete') {
        e.preventDefault();
        handlePress('C');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, handlePress]);

  return (
    <div className="flex flex-col items-center">
      {sharedMode && (
        <div
          data-testid="calc-turn-banner"
          className="w-[314px] sm:w-[356px] mb-2.5 px-3 py-1.5 border border-[#2c2c34] bg-[#0a0a0c] flex items-center justify-between gap-2 text-[10px] font-mono-rpg"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-1.5 h-1.5 shrink-0 ${
                sharedMode.editorUsername ? 'bg-[#f4f4f2] animate-pulse' : 'bg-[#5e5e66]'
              }`}
            />
            <span className="truncate font-display tracking-wider text-[#f4f4f2]">
              {sharedMode.editorUsername
                ? `CALCULANDO: ${sharedMode.editorUsername}`
                : 'TURNO LIBRE · EQUIPO'}
            </span>
          </div>

          {sharedMode.isOwnTurn ? (
            <button
              type="button"
              onClick={() => {
                soundEngine.playKeyPress();
                sharedMode.onReleaseTurn();
              }}
              data-testid="calc-release-turn-btn"
              className="px-2 py-0.5 border border-[#4a4a55] bg-[#141418] text-[9px] font-display text-[#f4f4f2] hover:border-[#f4f4f2] cursor-pointer shrink-0"
            >
              PASAR TURNO
            </button>
          ) : (
            !sharedMode.isLeader && (
              <span className="text-[9px] text-[#8e8e96] shrink-0">SOLO LÍDER =</span>
            )
          )}
        </div>
      )}

      <CalculatorChassis
        expression={expression}
        resultPreview={resultPreview}
        errorText={errorText}
        difficultyLabel={liveDifficultyInfo?.label ?? null}
        isLockedDifficulty={liveDifficultyInfo?.isLocked ?? false}
        isHighMagnitude={liveDifficultyInfo?.isHigh ?? false}
        interactive={!disabled}
        editKeysDisabled={Boolean(sharedMode?.lockedByOther)}
        activeKey={activeKey}
        onButtonPress={handlePress}
      />

      {lockedNotice && (
        <div
          data-testid="level-locked-notice"
          role="alert"
          className="w-[314px] sm:w-[356px] mt-3 px-3.5 py-2.5 bg-[#0a0a0c] border border-[#c82832] shadow-[inset_0_0_0_1px_rgba(200,40,50,0.22),0_12px_28px_rgba(0,0,0,0.75)] text-center space-y-1 animate-panel-enter"
        >
          <div className="font-pixel text-[10px] tracking-[0.14em] text-[#c82832]">
            NIVEL BLOQUEADO
          </div>
          <div className="font-display text-[11px] tracking-wider text-[#f4f4f2]">
            TU NIVEL MÁXIMO ACTUAL ES {lockedNotice.maxUnlockedLevel}
          </div>
          <div className="font-mono-rpg text-[11px] text-[#9a9aa2]">
            {lockedNotice.blockingUsername ? (
              <>
                {lockedNotice.blockingUsername} necesita superar el nivel{' '}
                {lockedNotice.maxUnlockedLevel} para avanzar (intento: NV.
                {lockedNotice.attemptedLevel}).
              </>
            ) : (
              <>
                SUPERA EL NIVEL {lockedNotice.maxUnlockedLevel} PARA DESBLOQUEAR EL SIGUIENTE.
              </>
            )}
          </div>
        </div>
      )}

      {!lockedNotice && sharedMode && teamLimitingUsername && (
        <div className="w-[314px] sm:w-[356px] mt-2.5 px-3 py-1 border border-[#2a2a32] bg-[#09090b] text-center text-[10px] font-mono-rpg text-[#9a9aa2]">
          Límite de sala: <span className="text-[#f4f4f2]">NV.{effectiveMaxLevel}</span> (
          {teamLimitingUsername})
        </div>
      )}

      <p className="mt-4 text-[11px] font-mono-rpg text-[#7c7c84] text-center max-w-xs tracking-wide">
        {sharedMode && !sharedMode.isLeader ? (
          <>
            Colabora con la operación.{' '}
            <span className="text-[#f4f4f2]">El líder pulsa = para iniciar.</span>
          </>
        ) : (
          <>
            Introduce una operación y pulsa{' '}
            <span className="text-[#f4f4f2] font-semibold">=</span> para abrir la grieta.
          </>
        )}
      </p>
    </div>
  );
};
