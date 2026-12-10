import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  evaluateExpression,
  toDisplayExpression,
  toggleSignInExpression,
} from '../calculator/mathEngine';
import { buildDifficultyProfile } from '../game/difficulty';
import { soundEngine } from '../audio/soundEngine';
import type { BattleConfig } from '../types/game';

interface CalculatorChassisProps {
  expression: string;
  resultPreview: string | null;
  errorText: string | null;
  difficultyLabel: string | null;
  isHighMagnitude?: boolean;
  interactive: boolean;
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
  isHighMagnitude = false,
  interactive,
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
              className={`text-[10px] font-display shrink-0 ml-2 px-1.5 py-0.5 border ${
                isHighMagnitude
                  ? 'border-[#f4f4f2] text-[#f4f4f2]'
                  : 'border-[#33333b] text-[#9a9aa2]'
              }`}
            >
              {difficultyLabel}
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
              disabled={!interactive}
              onClick={() => interactive && onButtonPress(btn.id)}
              data-calc-key={btn.id}
              aria-label={btn.id === '=' ? 'Igual, iniciar combate' : btn.label}
              className={`group relative h-12 sm:h-[52px] font-mono-rpg text-base sm:text-lg font-medium border transition-all duration-100 cursor-pointer disabled:opacity-80 disabled:cursor-default ${baseStyle} ${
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

interface CalculatorControllerProps {
  winStreak: number;
  disabled: boolean;
  externalExpression?: string;
  externalResult?: string | null;
  onTriggerFracture: (config: BattleConfig, rawExpression: string) => void;
}

export const CalculatorController: React.FC<CalculatorControllerProps> = ({
  winStreak,
  disabled,
  externalExpression,
  externalResult,
  onTriggerFracture,
}) => {
  const [expression, setExpression] = useState(externalExpression ?? '');
  const [resultPreview, setResultPreview] = useState<string | null>(externalResult ?? null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  useEffect(() => {
    if (externalExpression !== undefined) {
      setExpression(externalExpression);
    }
    if (externalResult !== undefined) {
      setResultPreview(externalResult);
    }
  }, [externalExpression, externalResult]);

  const liveDifficultyInfo = useMemo(() => {
    if (!expression.trim()) return null;
    const evalRes = evaluateExpression(expression);
    if (!evalRes.ok) return null;
    const profile = buildDifficultyProfile(evalRes.value, evalRes.primaryOperator, winStreak);
    return {
      label: `NV.${profile.level}`,
      isHigh: profile.level >= 5,
    };
  }, [expression, winStreak]);

  const flashKey = (keyId: string) => {
    setActiveKey(keyId);
    window.setTimeout(() => {
      setActiveKey((prev) => (prev === keyId ? null : prev));
    }, 110);
  };

  const handlePress = useCallback(
    (key: string) => {
      if (disabled) return;
      soundEngine.unlock();
      flashKey(key);
      setErrorText(null);

      if (key === 'C') {
        soundEngine.playKeyPress();
        setExpression('');
        setResultPreview(null);
        return;
      }

      if (key === 'DEL') {
        soundEngine.playKeyPress();
        setResultPreview(null);
        setExpression((prev) => prev.slice(0, -1));
        return;
      }

      if (key === 'SIGN') {
        soundEngine.playOperatorPress();
        setResultPreview(null);
        setExpression((prev) => toggleSignInExpression(prev));
        return;
      }

      if (key === '=') {
        const res = evaluateExpression(expression || '0');
        if (!res.ok) {
          soundEngine.playErrorBeep();
          setErrorText(res.message);
          return;
        }

        soundEngine.playEqualsResult();
        setResultPreview(res.formatted);

        const battleConfig = buildDifficultyProfile(res.value, res.primaryOperator, winStreak);
        const config: BattleConfig = {
          expression: res.normalizedExpression,
          formattedResult: res.formatted,
          resultValue: res.value,
          operator: res.primaryOperator,
          difficulty: battleConfig,
          maxHp: 20,
          streakAtStart: winStreak,
        };
        onTriggerFracture(config, expression || '0');
        return;
      }

      const isOp = key === '+' || key === '-' || key === '*' || key === '/';
      if (isOp) {
        soundEngine.playOperatorPress();
      } else {
        soundEngine.playKeyPress();
      }

      setExpression((prev) => {
        let base = prev;
        if (resultPreview !== null) {
          base = isOp ? resultPreview : '';
          setResultPreview(null);
        }

        if (base.length >= 42) return base;

        if (isOp) {
          if (!base) {
            return key === '-' ? '-' : `0${key}`;
          }
          const lastChar = base.slice(-1);
          if (lastChar === '+' || lastChar === '-' || lastChar === '*' || lastChar === '/') {
            if (key === '-' && lastChar !== '-') {
              return `${base}-`;
            }
            return `${base.slice(0, -1)}${key}`;
          }
          return `${base}${key}`;
        }

        if (key === '.') {
          const lastNum = base.split(/[+\-*/]/).pop() ?? '';
          if (lastNum.includes('.')) return base;
          if (!lastNum) return `${base}0.`;
          return `${base}.`;
        }

        if (key === '%') {
          if (!base || /[+\-*/.%]$/.test(base)) return base;
          return `${base}%`;
        }

        return `${base}${key}`;
      });
    },
    [disabled, expression, resultPreview, winStreak, onTriggerFracture]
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
      <CalculatorChassis
        expression={expression}
        resultPreview={resultPreview}
        errorText={errorText}
        difficultyLabel={liveDifficultyInfo?.label ?? null}
        isHighMagnitude={liveDifficultyInfo?.isHigh ?? false}
        interactive={!disabled}
        activeKey={activeKey}
        onButtonPress={handlePress}
      />

      <p className="mt-4 text-[11px] font-mono-rpg text-[#7c7c84] text-center max-w-xs tracking-wide">
        Introduce una operación y pulsa <span className="text-[#f4f4f2] font-semibold">=</span> para abrir la grieta.
      </p>
    </div>
  );
};
