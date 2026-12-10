import React, { useEffect, useRef, useState, useCallback } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { PixelHeartIcon } from './PixelIcons';

interface IntroSequenceProps {
  onComplete: () => void;
  reduceMotion?: boolean;
}

const NARRATIVE_LINES = [
  'Antes de que existiera el último número...',
  'Dos grandes órdenes de calculistas disputaban el significado del resultado.',
  'Una buscaba el orden. La otra, el caos.',
  'Cuando la última ecuación se quebró, algo despertó entre sus fragmentos.',
  'Desde entonces, cada operación abre una grieta.',
  'Y cada resultado exige ser defendido.',
];

type IntroStage = 'narration' | 'equation_fracture' | 'title_reveal';

interface Particle {
  x: number;
  y: number;
  z: number;
  vy: number;
  vx: number;
  symbol: string;
  alpha: number;
  size: number;
  glintPhase: number;
}

const MATH_GLYPHS = ['∑', '√', 'π', '÷', '×', '±', '=', 'Δ', '∞', '0', '1', '7', '9', '(', ')'];

export const IntroSequence: React.FC<IntroSequenceProps> = ({ onComplete, reduceMotion = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stage, setStage] = useState<IntroStage>('narration');
  const [lineIndex, setLineIndex] = useState(0);
  const [visibleChars, setVisibleChars] = useState(0);
  const [equationCracked, setEquationCracked] = useState(false);
  const [heartAppeared, setHeartAppeared] = useState(false);
  const [exiting, setExiting] = useState(false);
  const hasInteractedRef = useRef(false);

  const unlockAudioOnce = useCallback(() => {
    if (!hasInteractedRef.current) {
      hasInteractedRef.current = true;
      soundEngine.unlock();
    }
  }, []);

  // Pure monochrome drifting math particles + subtle camera depth
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    const particles: Particle[] = Array.from({ length: 44 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      z: 0.35 + Math.random() * 0.85,
      vy: -(0.1 + Math.random() * 0.22),
      vx: (Math.random() - 0.5) * 0.12,
      symbol: MATH_GLYPHS[Math.floor(Math.random() * MATH_GLYPHS.length)],
      alpha: 0.06 + Math.random() * 0.2,
      size: 11 + Math.floor(Math.random() * 9),
      glintPhase: Math.random() * Math.PI * 2,
    }));

    let time = 0;
    const render = () => {
      time += 0.012;
      ctx.fillStyle = '#050506';
      ctx.fillRect(0, 0, width, height);

      const camX = reduceMotion ? 0 : Math.sin(time * 0.42) * 16;
      const camY = reduceMotion ? 0 : Math.cos(time * 0.33) * 10;

      // Subtle neutral monochrome depth vignette
      const grad = ctx.createRadialGradient(
        width / 2 + camX * 0.35,
        height / 2 + camY * 0.35,
        30,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.72
      );
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.035)');
      grad.addColorStop(0.55, 'rgba(15, 15, 18, 0.25)');
      grad.addColorStop(1, 'rgba(5, 5, 6, 0.98)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const p of particles) {
        if (!reduceMotion) {
          p.y += p.vy * p.z;
          p.x += p.vx * p.z;
          if (p.y < -30) {
            p.y = height + 30;
            p.x = Math.random() * width;
          }
          if (p.x < -30) p.x = width + 30;
          if (p.x > width + 30) p.x = -30;
        }

        const drawX = p.x + camX * p.z;
        const drawY = p.y + camY * p.z;
        const glint = !reduceMotion && Math.sin(time * 1.4 + p.glintPhase) > 0.96 ? 0.24 : 0;
        ctx.font = `${Math.round(p.size * (0.85 + p.z * 0.28))}px "IBM Plex Mono", monospace`;
        ctx.fillStyle =
          p.z > 0.92
            ? `rgba(244, 244, 242, ${Math.min(0.45, p.alpha + glint)})`
            : `rgba(154, 154, 162, ${Math.min(0.32, p.alpha + glint)})`;
        ctx.fillText(p.symbol, drawX, drawY);
      }

      animId = window.requestAnimationFrame(render);
    };

    animId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
    };
  }, [reduceMotion]);

  // Progressive typewriter effect
  useEffect(() => {
    if (stage !== 'narration') return;
    const currentLine = NARRATIVE_LINES[lineIndex];
    if (!currentLine) return;

    if (reduceMotion) {
      setVisibleChars(currentLine.length);
      const t = window.setTimeout(() => {
        if (lineIndex < NARRATIVE_LINES.length - 1) {
          setLineIndex((i) => i + 1);
          setVisibleChars(0);
        } else {
          setStage('equation_fracture');
        }
      }, 1700);
      return () => window.clearTimeout(t);
    }

    if (visibleChars < currentLine.length) {
      const charDelay = currentLine[visibleChars] === '.' ? 95 : 35;
      const timer = window.setTimeout(() => {
        setVisibleChars((c) => c + 1);
        if (hasInteractedRef.current && visibleChars % 2 === 0) {
          soundEngine.playTypeTick();
        }
      }, charDelay);
      return () => window.clearTimeout(timer);
    }

    const pauseTimer = window.setTimeout(() => {
      if (lineIndex < NARRATIVE_LINES.length - 1) {
        setLineIndex((i) => i + 1);
        setVisibleChars(0);
      } else {
        setStage('equation_fracture');
      }
    }, 1500);

    return () => window.clearTimeout(pauseTimer);
  }, [stage, lineIndex, visibleChars, reduceMotion]);

  // Central equation distortion & vertical fracture -> red heart -> title reveal
  useEffect(() => {
    if (stage !== 'equation_fracture') return;

    const crackTimer = window.setTimeout(() => {
      setEquationCracked(true);
      if (hasInteractedRef.current) {
        soundEngine.playFractureSplit();
      }
    }, reduceMotion ? 250 : 820);

    const heartTimer = window.setTimeout(() => {
      setHeartAppeared(true);
      if (hasInteractedRef.current) {
        soundEngine.playHeartSpawn();
      }
    }, reduceMotion ? 500 : 1380);

    const titleTimer = window.setTimeout(() => {
      setStage('title_reveal');
    }, reduceMotion ? 1100 : 2700);

    return () => {
      window.clearTimeout(crackTimer);
      window.clearTimeout(heartTimer);
      window.clearTimeout(titleTimer);
    };
  }, [stage, reduceMotion]);

  const finishIntro = useCallback(() => {
    unlockAudioOnce();
    if (exiting) return;
    soundEngine.playKeyPress();
    soundEngine.setMusic('ambient');
    setExiting(true);
    window.setTimeout(() => {
      onComplete();
    }, reduceMotion ? 60 : 520);
  }, [exiting, onComplete, reduceMotion, unlockAudioOnce]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      unlockAudioOnce();
      if (stage === 'title_reveal') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          finishIntro();
        }
      } else if (stage === 'narration' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        const currentLine = NARRATIVE_LINES[lineIndex];
        if (visibleChars < currentLine.length) {
          setVisibleChars(currentLine.length);
        } else if (lineIndex < NARRATIVE_LINES.length - 1) {
          setLineIndex((i) => i + 1);
          setVisibleChars(0);
        } else {
          setStage('equation_fracture');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [stage, lineIndex, visibleChars, finishIntro, unlockAudioOnce]);

  const handleStageClick = () => {
    unlockAudioOnce();
    if (stage === 'title_reveal') {
      finishIntro();
    } else if (stage === 'narration') {
      const currentLine = NARRATIVE_LINES[lineIndex];
      if (visibleChars < currentLine.length) {
        setVisibleChars(currentLine.length);
      }
    }
  };

  const currentText = NARRATIVE_LINES[lineIndex]?.slice(0, visibleChars) ?? '';

  return (
    <div
      onClick={handleStageClick}
      className={`fixed inset-0 z-30 flex flex-col items-center justify-center overflow-hidden bg-[#050506] transition-opacity duration-500 ${
        exiting ? 'opacity-0 scale-[1.015]' : 'opacity-100 scale-100'
      }`}
      role="region"
      aria-label="Introducción cinematográfica de Calculator Fracture"
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          finishIntro();
        }}
        className="fixed top-4 right-5 z-40 px-3 py-1.5 border border-[#2c2c33] bg-[#0a0a0c]/90 font-display text-[11px] tracking-wider text-[#9a9aa2] hover:border-[#f4f4f2] hover:text-[#f4f4f2] active:translate-y-0.5 transition-colors cursor-pointer"
      >
        SALTAR INTRO &raquo;
      </button>

      <div className="relative z-10 w-full max-w-2xl px-6 text-center flex flex-col items-center justify-center min-h-[280px]">
        {stage === 'narration' && (
          <div className="space-y-6">
            <div className="flex items-center justify-center gap-2 text-[10px] font-display text-[#9a9aa2] tracking-[0.28em]">
              <span>ARCHIVO</span>
              <span>0{lineIndex + 1}</span>
              <span>/</span>
              <span>0{NARRATIVE_LINES.length}</span>
            </div>

            <p className="min-h-[84px] flex items-center justify-center font-mono-rpg text-lg sm:text-2xl leading-relaxed text-[#f4f4f2] tracking-wide">
              <span>
                {currentText}
                <span className="inline-block w-2 h-5 ml-1.5 align-middle bg-[#f4f4f2] animate-blink-prompt" />
              </span>
            </p>
          </div>
        )}

        {stage === 'equation_fracture' && (
          <div className="relative flex flex-col items-center justify-center py-8">
            <div className="relative flex items-center justify-center h-28 w-72 sm:w-96 select-none">
              <div
                className={`font-display text-2xl sm:text-4xl text-[#f4f4f2] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  equationCracked ? '-translate-x-10 sm:-translate-x-14 -rotate-3 opacity-85' : 'translate-x-0'
                }`}
                style={{ clipPath: 'inset(0 50% 0 0)' }}
              >
                ∑(x) = Ω
              </div>

              <div
                className={`absolute font-display text-2xl sm:text-4xl text-[#f4f4f2] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  equationCracked ? 'translate-x-10 sm:translate-x-14 rotate-3 opacity-85' : 'translate-x-0'
                }`}
                style={{ clipPath: 'inset(0 0 0 50%)' }}
              >
                ∑(x) = Ω
              </div>

              {/* Razor-thin monochrome white fracture line */}
              <div
                className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[1.5px] bg-[#f4f4f2] transition-all duration-500 ${
                  equationCracked ? 'h-24 opacity-95' : 'h-0 opacity-0'
                }`}
              />

              {/* Red pixel heart emerges between the two halves */}
              {heartAppeared && (
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 animate-heart-emerge">
                  <PixelHeartIcon size={28} />
                </div>
              )}
            </div>
          </div>
        )}

        {stage === 'title_reveal' && (
          <div className="flex flex-col items-center gap-6">
            <div className="flex items-center gap-3 text-[#9a9aa2] text-[11px] font-display tracking-[0.28em]">
              <span className="h-[1px] w-8 bg-[#3d3d45]" />
              <span>CRÓNICA ARITMÉTICA</span>
              <span className="h-[1px] w-8 bg-[#3d3d45]" />
            </div>

            <div className="relative px-4 py-2">
              <h1 className="font-pixel text-2xl sm:text-4xl leading-tight text-[#f4f4f2] animate-title-reveal">
                CALCULATOR
                <span className="block mt-3 text-[#9a9aa2]">FRACTURE</span>
              </h1>
            </div>

            <div className="flex items-center gap-3">
              <PixelHeartIcon size={16} className="animate-heart-beat" />
              <span className="font-mono-rpg text-xs sm:text-sm text-[#9a9aa2]">
                Cada resultado abre una grieta.
              </span>
              <PixelHeartIcon size={16} className="animate-heart-beat" />
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                finishIntro();
              }}
              className="mt-4 px-6 py-3 border border-[#f4f4f2] bg-[#0e0e11] font-pixel text-xs text-[#f4f4f2] tracking-wider hover:bg-[#f4f4f2] hover:text-[#050506] active:translate-y-0.5 transition-colors cursor-pointer animate-blink-prompt"
            >
              PULSA PARA CONTINUAR
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
