import React, { useEffect, useRef, useState, useCallback } from 'react';
import { removeUserAvatar, uploadUserAvatar } from '../services/profileService';
import { PlayerAvatar } from './PixelIcons';
import { soundEngine } from '../audio/soundEngine';
import type { UserProfile } from '../types/game';

interface AvatarCropModalProps {
  profile: UserProfile;
  onProfileUpdated: (profile: UserProfile) => void;
  onClose: () => void;
}

const ACCEPTED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const CROP_VIEW_SIZE = 224;
const EXPORT_SIZE = 256;

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  profile,
  onProfileUpdated,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(
    null
  );

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const clampPan = useCallback(
    (img: HTMLImageElement, nextZoom: number, nextX: number, nextY: number) => {
      const baseScale = Math.max(CROP_VIEW_SIZE / img.naturalWidth, CROP_VIEW_SIZE / img.naturalHeight);
      const drawW = img.naturalWidth * baseScale * nextZoom;
      const drawH = img.naturalHeight * baseScale * nextZoom;
      const maxOffsetX = Math.max(0, (drawW - CROP_VIEW_SIZE) / 2);
      const maxOffsetY = Math.max(0, (drawH - CROP_VIEW_SIZE) / 2);
      return {
        x: Math.max(-maxOffsetX, Math.min(maxOffsetX, nextX)),
        y: Math.max(-maxOffsetY, Math.min(maxOffsetY, nextY)),
      };
    },
    []
  );

  const drawCanvas = useCallback(
    (canvas: HTMLCanvasElement | null, size: number, showGrid: boolean) => {
      if (!canvas || !loadedImage) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#070709';
      ctx.fillRect(0, 0, size, size);

      const scaleFactor = size / CROP_VIEW_SIZE;
      const baseScale = Math.max(
        CROP_VIEW_SIZE / loadedImage.naturalWidth,
        CROP_VIEW_SIZE / loadedImage.naturalHeight
      );
      const drawW = loadedImage.naturalWidth * baseScale * zoom * scaleFactor;
      const drawH = loadedImage.naturalHeight * baseScale * zoom * scaleFactor;
      const drawX = (size - drawW) / 2 + pan.x * scaleFactor;
      const drawY = (size - drawH) / 2 + pan.y * scaleFactor;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(loadedImage, drawX, drawY, drawW, drawH);

      if (showGrid) {
        ctx.strokeStyle = 'rgba(244, 244, 242, 0.22)';
        ctx.lineWidth = 1;
        const third = size / 3;
        ctx.beginPath();
        ctx.moveTo(third, 0);
        ctx.lineTo(third, size);
        ctx.moveTo(third * 2, 0);
        ctx.lineTo(third * 2, size);
        ctx.moveTo(0, third);
        ctx.lineTo(size, third);
        ctx.moveTo(0, third * 2);
        ctx.lineTo(size, third * 2);
        ctx.stroke();
      }
    },
    [loadedImage, zoom, pan]
  );

  useEffect(() => {
    drawCanvas(cropCanvasRef.current, CROP_VIEW_SIZE, true);
    drawCanvas(previewCanvasRef.current, 64, false);
  }, [drawCanvas]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setInfoMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ACCEPTED_MIME.has(file.type)) {
      soundEngine.playErrorBeep();
      setErrorMsg('Formato no admitido. Selecciona una imagen PNG, JPG o WEBP.');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_INPUT_BYTES) {
      soundEngine.playErrorBeep();
      setErrorMsg('El archivo supera los 8 MB máximos permitidos.');
      e.target.value = '';
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      if (img.naturalWidth < 32 || img.naturalHeight < 32) {
        soundEngine.playErrorBeep();
        setErrorMsg('La imagen es demasiado pequeña (mínimo 32×32 px).');
        return;
      }
      soundEngine.playKeyPress();
      setLoadedImage(img);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      soundEngine.playErrorBeep();
      setErrorMsg('No se pudo leer la imagen seleccionada.');
    };
    img.src = objectUrl;
  };

  const handleZoomChange = (nextZoom: number) => {
    setZoom(nextZoom);
    if (loadedImage) {
      setPan((prev) => clampPan(loadedImage, nextZoom, prev.x, prev.y));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!loadedImage || busy) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragging || !dragStartRef.current || !loadedImage) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    setPan(
      clampPan(loadedImage, zoom, dragStartRef.current.panX + dx, dragStartRef.current.panY + dy)
    );
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const exportCroppedBlob = async (): Promise<Blob | null> => {
    if (!loadedImage) return null;
    const offscreen = document.createElement('canvas');
    offscreen.width = EXPORT_SIZE;
    offscreen.height = EXPORT_SIZE;
    drawCanvas(offscreen, EXPORT_SIZE, false);

    const toBlob = (type: string, quality?: number) =>
      new Promise<Blob | null>((resolve) => offscreen.toBlob(resolve, type, quality));

    const webpBlob = await toBlob('image/webp', 0.9);
    if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size <= 2 * 1024 * 1024) {
      return webpBlob;
    }
    const pngBlob = await toBlob('image/png');
    if (pngBlob && pngBlob.size <= 2 * 1024 * 1024) {
      return pngBlob;
    }
    return toBlob('image/jpeg', 0.88);
  };

  const handleConfirmUpload = async () => {
    if (!loadedImage || busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);

    const blob = await exportCroppedBlob();
    if (!blob) {
      setBusy(false);
      soundEngine.playErrorBeep();
      setErrorMsg('Error al procesar el recorte cuadrado.');
      return;
    }

    const res = await uploadUserAvatar(profile.id, blob, profile.avatar_path);
    setBusy(false);

    if (!res.ok || !res.profile) {
      soundEngine.playErrorBeep();
      setErrorMsg(res.message ?? 'Error al guardar la fotografía.');
      return;
    }

    soundEngine.playEqualsResult();
    onProfileUpdated(res.profile);
    onClose();
  };

  const handleRemoveAvatar = async () => {
    if (busy || (!profile.avatar_url && !profile.avatar_path)) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);

    const res = await removeUserAvatar(profile.id, profile.avatar_path);
    setBusy(false);

    if (!res.ok || !res.profile) {
      soundEngine.playErrorBeep();
      setErrorMsg(res.message ?? 'No se pudo eliminar la fotografía.');
      return;
    }

    soundEngine.playKeyPress();
    onProfileUpdated(res.profile);
    setLoadedImage(null);
    setInfoMsg('Fotografía eliminada. Avatar predeterminado restaurado.');
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-label="Editar fotografía de perfil"
    >
      <div className="w-full max-w-[460px] rpg-panel pixel-corners p-5 sm:p-6 animate-panel-enter max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#25252b]">
          <div>
            <h2 className="font-pixel text-xs text-[#f4f4f2]">FOTOGRAFÍA DE PERFIL</h2>
            <p className="text-[10px] font-mono-rpg text-[#9a9aa2] mt-1">
              PNG, JPG o WEBP · Recorte cuadrado 1:1
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              soundEngine.playKeyPress();
              onClose();
            }}
            className="rpg-btn px-2.5 py-1 text-xs"
          >
            X
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileChange}
          className="hidden"
          data-testid="avatar-file-input"
        />

        {!loadedImage ? (
          <div className="space-y-4">
            <div className="p-5 bg-[#08080a] border border-[#282830] flex flex-col items-center gap-3 text-center">
              <PlayerAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size={84}
              />
              <div className="text-xs font-mono-rpg text-[#9a9aa2]">
                {profile.avatar_url ? 'Avatar personalizado activo' : 'Avatar predeterminado activo'}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="rpg-btn rpg-btn--primary text-xs px-4 py-2.5"
              >
                SELECCIONAR IMAGEN
              </button>
            </div>

            {profile.avatar_url && (
              <button
                type="button"
                disabled={busy}
                onClick={handleRemoveAvatar}
                className="rpg-btn w-full py-2 text-xs border-[#c82832] text-[#f4f4f2] hover:bg-[#1e0b0d]"
              >
                {busy ? 'ELIMINANDO...' : 'ELIMINAR FOTOGRAFÍA Y USAR PREDETERMINADO'}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-5 p-4 bg-[#08080a] border border-[#282830]">
              <div className="flex flex-col items-center gap-1.5">
                <canvas
                  ref={cropCanvasRef}
                  width={CROP_VIEW_SIZE}
                  height={CROP_VIEW_SIZE}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="border border-[#f4f4f2] touch-none cursor-grab active:cursor-grabbing"
                />
                <span className="text-[10px] font-mono-rpg text-[#7c7c86]">
                  Arrastra para ajustar el encuadre
                </span>
              </div>

              <div className="flex flex-col items-center gap-2">
                <span className="font-display text-[10px] text-[#9a9aa2]">VISTA PREVIA</span>
                <canvas
                  ref={previewCanvasRef}
                  width={64}
                  height={64}
                  className="border border-[#f4f4f2]"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="rpg-btn text-[10px] px-2.5 py-1 mt-1"
                >
                  CENTRAR
                </button>
              </div>
            </div>

            <div className="p-3 bg-[#0a0a0c] border border-[#26262c] space-y-2">
              <div className="flex justify-between text-xs font-mono-rpg">
                <span className="text-[#f4f4f2]">Ampliación (Zoom)</span>
                <span className="text-[#9a9aa2]">{zoom.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                disabled={busy}
                onChange={(e) => handleZoomChange(Number(e.target.value))}
                className="w-full accent-[#f4f4f2] cursor-pointer"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="rpg-btn text-xs py-2.5"
              >
                CAMBIAR ARCHIVO
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmUpload}
                className="rpg-btn rpg-btn--primary flex-1 text-xs py-2.5"
              >
                {busy ? 'GUARDANDO...' : 'CONFIRMAR Y GUARDAR'}
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 px-3 py-2 border border-[#c82832] bg-[#16090b] text-xs font-mono-rpg text-[#f4f4f2]">
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="mt-3 px-3 py-2 border border-[#f4f4f2] bg-[#131317] text-xs font-mono-rpg text-[#f4f4f2]">
            {infoMsg}
          </div>
        )}
      </div>
    </div>
  );
};
