import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { RiCloseLine, RiCropLine, RiEraserLine, RiGridLine, RiRestartLine } from 'react-icons/ri';
import { compressImage, removeBackground } from '../../utils/imageProcessor';
import { isBackgroundRemovalCancelledError } from '../../utils/bgRemoval/onnxMatting.js';

const BG_STAGE_LABELS = {
  'loading-model': 'Descargando modelo…',
  'verifying-model': 'Verificando integridad…',
  initializing: 'Inicializando motor…',
  inferring: 'Quitando fondo…',
  finalizing: 'Aplicando transparencia…',
};
import { drawLogoBorder, fillClosedTransparentAreas } from '../../utils/logoCanvas';
import { DEFAULT_LOGO_EDITS, normalizeLogoEdits } from '../../utils/sponsorSettings';
import { SPONSOR_MAX_FILE_SIZE, validateSponsorFile } from '../../services/sponsors';

const SIZE = 640;
const GUIDE_DURATION = 1000;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function getFrame(settings, image) {
  const radians = settings.rotation * Math.PI / 180;
  const rotatedWidth = Math.abs(Math.cos(radians)) * image.width + Math.abs(Math.sin(radians)) * image.height;
  const rotatedHeight = Math.abs(Math.sin(radians)) * image.width + Math.abs(Math.cos(radians)) * image.height;
  const ratio = { square: 1, wide: 2, tall: 0.5 }[settings.aspect] || clamp(rotatedWidth / rotatedHeight, 0.12, 8);
  return { width: Math.round(Math.min(SIZE, SIZE * ratio)), height: Math.round(Math.min(SIZE, SIZE / ratio)), rotatedWidth, rotatedHeight, radians };
}

function visibleBounds(context, width, height) {
  const { data } = context.getImageData(0, 0, width, height);
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] < 12) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  return right < left ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

function analyzeLogo(image) {
  // Sample once per source image so the checkerboard stays stable while editing.
  const scale = Math.min(1, 320 / Math.max(image.width, image.height));
  const sample = document.createElement('canvas');
  const width = sample.width = Math.max(1, Math.round(image.width * scale));
  const height = sample.height = Math.max(1, Math.round(image.height * scale));
  const context = sample.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  let luminance = 0;
  let weight = 0;
  for (let pixel = 0; pixel < data.length; pixel += 4) {
    const alpha = data[pixel + 3] / 255;
    if (alpha < 0.05) continue;
    luminance += (data[pixel] * 0.2126 + data[pixel + 1] * 0.7152 + data[pixel + 2] * 0.0722) * alpha;
    weight += alpha;
  }
  const box = visibleBounds(context, width, height);
  return {
    checkerTone: weight && luminance / weight >= 150 ? 'dark' : 'light',
    centerOffset: box ? {
      x: ((box.left + box.width / 2) / width - 0.5) * image.width,
      y: ((box.top + box.height / 2) / height - 0.5) * image.height,
    } : { x: 0, y: 0 },
  };
}

function getLogoGeometry(image, settings) {
  const frame = getFrame(settings, image);
  const padding = Math.min(settings.border ? settings.borderWidth + 6 : 8, Math.min(frame.width, frame.height) / 4);
  const fit = Math.min((frame.width - 2 * padding) / frame.rotatedWidth, (frame.height - 2 * padding) / frame.rotatedHeight);
  return { frame, scale: Math.max(0.001, fit) * settings.zoom };
}

function getCenteredPosition(image, settings, offset) {
  if (!image || !offset) return { x: 0, y: 0 };
  const { frame, scale } = getLogoGeometry(image, settings);
  const cos = Math.cos(frame.radians);
  const sin = Math.sin(frame.radians);
  return {
    x: clamp(-(offset.x * cos - offset.y * sin) * scale, -320, 320),
    y: clamp(-(offset.x * sin + offset.y * cos) * scale, -320, 320),
  };
}

function makeLogo(image, settings, output) {
  const { frame, scale } = getLogoGeometry(image, settings);
  const work = document.createElement('canvas');
  work.width = work.height = SIZE;
  const context = work.getContext('2d', { willReadFrequently: true });
  context.save();
  context.translate(SIZE / 2 + settings.x, SIZE / 2 + settings.y);
  context.rotate(frame.radians);
  context.drawImage(image, -image.width * scale / 2, -image.height * scale / 2, image.width * scale, image.height * scale);
  context.restore();
  if (settings.fill) fillClosedTransparentAreas(context, SIZE, settings.fillColor);
  if (settings.border) drawLogoBorder(context, SIZE, settings.borderColor, 'square', settings.borderWidth);

  output.width = frame.width; output.height = frame.height;
  const ctx = output.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(work, (SIZE - frame.width) / 2, (SIZE - frame.height) / 2, frame.width, frame.height, 0, 0, frame.width, frame.height);
  return visibleBounds(ctx, frame.width, frame.height);
}

function fileFromCanvas(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (!blob) return reject(new Error('No se pudo generar el logo.'));
    resolve(new File([blob], 'processed.png', { type: 'image/png' }));
  }, 'image/png'));
}

export default function SponsorLogoEditor({ original, cutout: initialCutout, initialSettings, leagueColor, onConfirm, onClose }) {
  const [settings, setSettings] = useState(() => normalizeLogoEdits({ ...initialSettings, removeBg: Boolean(initialSettings?.removeBg && initialCutout) }));
  const [cutout, setCutout] = useState(initialCutout || null);
  const [loadedImage, setLoadedImage] = useState(null);
  const [originalUrl, setOriginalUrl] = useState('');
  const [background, setBackground] = useState('transparent');
  const [toolSection, setToolSection] = useState('frame');
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [isRemovingBg, setIsRemovingBg] = useState(false);
  const [bgStage, setBgStage] = useState('');
  const [error, setError] = useState('');
  const bgAbortRef = useRef(null);
  const [showGrid, setShowGrid] = useState(true);
  const [centerGuides, setCenterGuides] = useState({ x: false, y: false });
  const [artboardSize, setArtboardSize] = useState({ width: 320, height: 240 });
  const dialog = useRef(null);
  const artboard = useRef(null);
  const canvas = useRef(null);
  const bounds = useRef(null);
  const drag = useRef(null);
  const pointers = useRef(new Map());
  const guideTimers = useRef({ x: null, y: null });
  const activeFile = settings.removeBg && cutout ? cutout : original;
  const image = loadedImage?.file === activeFile ? loadedImage.image : null;
  const analysis = image ? loadedImage.analysis : null;
  const frame = image ? getFrame(settings, image) : { width: SIZE, height: SIZE };
  const frameScale = Math.min(artboardSize.width / frame.width, artboardSize.height / frame.height, 1);
  const centerPosition = getCenteredPosition(image, settings, analysis?.centerOffset);
  const checkerTone = analysis?.checkerTone || 'light';
  const edit = (patch) => setSettings((current) => normalizeLogoEdits({ ...current, ...patch }));

  const clearCenterGuide = (axis) => {
    clearTimeout(guideTimers.current[axis]);
    guideTimers.current[axis] = null;
    setCenterGuides((current) => current[axis] ? { ...current, [axis]: false } : current);
  };

  const showCenterGuide = (axis) => {
    clearTimeout(guideTimers.current[axis]);
    setCenterGuides((current) => ({ ...current, [axis]: true }));
    guideTimers.current[axis] = setTimeout(() => {
      guideTimers.current[axis] = null;
      setCenterGuides((current) => ({ ...current, [axis]: false }));
    }, GUIDE_DURATION);
  };

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setArtboardSize({ width, height });
    });
    observer.observe(artboard.current);
    const timers = guideTimers.current;
    return () => {
      observer.disconnect();
      clearTimeout(timers.x);
      clearTimeout(timers.y);
    };
  }, []);

  useEffect(() => {
    const url = URL.createObjectURL(original);
    setOriginalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [original]);

  useEffect(() => {
    const url = URL.createObjectURL(activeFile);
    const next = new Image();
    let cancelled = false;
    next.onload = () => { if (!cancelled) setLoadedImage({ file: activeFile, image: next, analysis: analyzeLogo(next) }); };
    next.onerror = () => { if (!cancelled) setError('No se pudo abrir la imagen. Selecciona otro archivo.'); };
    next.src = url;
    return () => { cancelled = true; URL.revokeObjectURL(url); };
  }, [activeFile]);

  useLayoutEffect(() => {
    if (image && canvas.current) bounds.current = makeLogo(image, settings, canvas.current);
  }, [image, settings]);

  useEffect(() => {
    const element = canvas.current;
    const wheel = (event) => {
      if (busy || compare) return;
      event.preventDefault();
      setSettings((current) => normalizeLogoEdits({ ...current, trim: false, zoom: current.zoom + (event.deltaY < 0 ? 0.05 : -0.05) }));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [busy, compare]);

  useEffect(() => () => {
    const controller = bgAbortRef.current;
    bgAbortRef.current = null;
    controller?.abort();
  }, []);

  const cancelBackground = () => {
    const controller = bgAbortRef.current;
    bgAbortRef.current = null;
    controller?.abort();
    setIsRemovingBg(false);
    setBgStage('');
    setBusy(false);
  };

  const toggleBackground = async () => {
    if (settings.removeBg) { edit({ removeBg: false }); return; }
    if (cutout) { edit({ removeBg: true }); return; }
    const controller = new AbortController();
    bgAbortRef.current?.abort();
    bgAbortRef.current = controller;
    setBusy(true); setIsRemovingBg(true); setBgStage('initializing'); setError('');
    try {
      const result = await removeBackground(original, 'logo', {
        signal: controller.signal,
        onProgress: (stage) => {
          if (bgAbortRef.current === controller) setBgStage(stage);
        },
      });
      URL.revokeObjectURL(result.preview);
      if (bgAbortRef.current !== controller || controller.signal.aborted) return;
      const cutoutFile = result.file.size > SPONSOR_MAX_FILE_SIZE ? await compressImage(result.file, 1600, 0.92) : result.file;
      validateSponsorFile(cutoutFile);
      if (bgAbortRef.current !== controller || controller.signal.aborted) return;
      setCutout(cutoutFile); edit({ removeBg: true });
    } catch (failure) {
      if (isBackgroundRemovalCancelledError(failure) || bgAbortRef.current !== controller) return;
      setError(failure.message || 'No se pudo eliminar el fondo.');
    } finally {
      if (bgAbortRef.current === controller) {
        bgAbortRef.current = null;
        setIsRemovingBg(false);
        setBgStage('');
        setBusy(false);
      }
    }
  };

  const confirm = async () => {
    if (!image || busy) return;
    setBusy(true); setError('');
    try {
      const source = canvas.current;
      const box = bounds.current;
      if (!box) throw new Error('El logo está fuera del encuadre. Centra la imagen para continuar.');
      let result = source;
      if (settings.trim && settings.aspect === 'auto') {
        result = document.createElement('canvas');
        result.width = box.width + 16; result.height = box.height + 16;
        result.getContext('2d').drawImage(source, box.left, box.top, box.width, box.height, 8, 8, box.width, box.height);
      }
      const processed = await fileFromCanvas(result);
      onConfirm({ original, processed, cutout: settings.removeBg ? cutout : null, settings });
    } catch (failure) { setError(failure.message); setBusy(false); }
  };

  const handlePointerDown = (event) => {
    if (!image || busy || compare || event.button > 0 || pointers.current.size >= 2) return;
    clearCenterGuide('x');
    clearCenterGuide('y');
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current = { distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), zoom: settings.zoom };
      return;
    }
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: settings.x, startY: settings.y, snapped: { x: false, y: false } };
  };
  const handlePointerMove = (event) => {
    const origin = drag.current;
    if (!origin || !pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (origin.distance && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      edit({ trim: false, zoom: origin.zoom * Math.hypot(b.x - a.x, b.y - a.y) / origin.distance });
      return;
    }
    if (origin.id !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const scale = { x: canvas.current.width / rect.width, y: canvas.current.height / rect.height };
    const position = {
      x: clamp(origin.startX + (event.clientX - origin.x) * scale.x, -320, 320),
      y: clamp(origin.startY + (event.clientY - origin.y) * scale.y, -320, 320),
    };
    const threshold = event.pointerType === 'touch' ? 11 : 8;
    for (const axis of ['x', 'y']) {
      // A slightly wider release threshold keeps the logo steady inside the snap area.
      const wasSnapped = origin.snapped[axis];
      const snapped = Math.abs(position[axis] - centerPosition[axis]) / scale[axis] <= threshold + (wasSnapped ? 5 : 0);
      if (snapped) {
        position[axis] = centerPosition[axis];
        if (!wasSnapped) showCenterGuide(axis);
      } else if (wasSnapped) {
        clearCenterGuide(axis);
      }
      origin.snapped[axis] = snapped;
    }
    edit({ trim: false, ...position });
  };
  const finishDrag = (event) => {
    if (!pointers.current.delete(event.pointerId)) return;
    const remaining = [...pointers.current.entries()][0];
    drag.current = remaining ? { id: remaining[0], x: remaining[1].x, y: remaining[1].y, startX: settings.x, startY: settings.y, snapped: { x: false, y: false } } : null;
  };

  const centerLogo = () => {
    edit(centerPosition);
    showCenterGuide('x');
    showCenterGuide('y');
  };

  const handleKeyDown = (event) => {
    const directions = { ArrowLeft: ['x', -5], ArrowRight: ['x', 5], ArrowUp: ['y', -5], ArrowDown: ['y', 5] };
    if (!image || busy || compare || !Object.hasOwn(directions, event.key)) return;
    event.preventDefault();
    const [axis, step] = directions[event.key];
    const previous = settings[axis] - centerPosition[axis];
    const next = settings[axis] + step;
    const distance = next - centerPosition[axis];
    const centered = Math.abs(distance) < 0.01 || previous * distance < 0;
    if (centered) showCenterGuide(axis);
    else clearCenterGuide(axis);
    edit({ trim: false, [axis]: centered ? centerPosition[axis] : next });
  };

  return (
    <EditorDialog ref={dialog} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }} aria-labelledby="sponsor-logo-title">
      <header><h2 id="sponsor-logo-title">Editar logo</h2><button type="button" className="icon" aria-label="Cerrar editor" disabled={busy} onClick={onClose}><RiCloseLine /></button></header>
      <div className="editor-body">
        <section className="image-panel">
          <div className="backgrounds" role="group" aria-label="Fondo de la vista previa">
            {[['transparent', 'Transparente'], ['#ffffff', 'Claro'], ['#18242c', 'Oscuro'], [leagueColor || '#1cb0f6', 'Liga']].map(([value, label], index) => <button key={index} type="button" className="swatch" aria-pressed={background === value} onClick={() => setBackground(value)}><span className={value === 'transparent' ? `checker-swatch ${checkerTone}` : undefined} style={value === 'transparent' ? undefined : { backgroundColor: value }} />{label}</button>)}
          </div>
          <div className="artboard" ref={artboard} data-checker-tone={checkerTone} data-transparent={background === 'transparent'} data-compare={compare} style={compare && background !== 'transparent' ? { backgroundColor: background } : undefined}>
            <div className="crop-frame" style={{ width: frame.width * frameScale, height: frame.height * frameScale, visibility: compare ? 'hidden' : 'visible', backgroundColor: background === 'transparent' ? undefined : background, backgroundImage: background === 'transparent' ? undefined : 'none' }}>
              <canvas ref={canvas} tabIndex={0} aria-label="Logo editable. Usa las flechas para moverlo." onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={finishDrag} onPointerCancel={finishDrag} onLostPointerCapture={finishDrag} onKeyDown={handleKeyDown} />
              {image && <div className="crop-guides" aria-hidden="true">
                {showGrid && <div className="crop-grid"><i className="vertical first" /><i className="vertical second" /><i className="horizontal first" /><i className="horizontal second" /></div>}
                <i className="crop-corner top-left" /><i className="crop-corner top-right" /><i className="crop-corner bottom-left" /><i className="crop-corner bottom-right" />
                <div className="center-guide vertical" data-axis="x" data-active={centerGuides.x} />
                <div className="center-guide horizontal" data-axis="y" data-active={centerGuides.y} />
              </div>}
            </div>
            {compare && <img src={originalUrl} alt="Imagen original" />}
            {busy && (
              <div className="processing" role="status" aria-live="polite">
                <span>{isRemovingBg ? (BG_STAGE_LABELS[bgStage] || 'Procesando imagen…') : 'Procesando imagen…'}</span>
                {isRemovingBg && <button type="button" onClick={cancelBackground}>Cancelar</button>}
              </div>
            )}
          </div>
          <div className="image-actions"><button type="button" aria-pressed={compare} onClick={() => { clearCenterGuide('x'); clearCenterGuide('y'); setCompare((value) => !value); }}>{compare ? 'Ver resultado' : 'Ver original'}</button><button type="button" disabled={busy || compare || !image} onClick={centerLogo}><RiCropLine /> Centrar</button><button type="button" disabled={busy} onClick={() => { clearCenterGuide('x'); clearCenterGuide('y'); setSettings({ ...DEFAULT_LOGO_EDITS }); setCompare(false); }}><RiRestartLine /> Restablecer</button><button type="button" className="grid-toggle" aria-label="Cuadrícula" title={showGrid ? 'Ocultar cuadrícula' : 'Mostrar cuadrícula'} aria-pressed={showGrid} disabled={compare} onClick={() => setShowGrid((visible) => !visible)}><RiGridLine aria-hidden="true" /></button></div>
          <small className="drag-hint">Arrastra el logo. Las guías ayudan a centrarlo.</small>
        </section>
        <section className="controls">
          <div className="tool-tabs" role="group" aria-label="Herramientas del logo">
            <button type="button" aria-pressed={toolSection === 'frame'} onClick={() => setToolSection('frame')}>Encuadre</button>
            <button type="button" aria-pressed={toolSection === 'appearance'} onClick={() => setToolSection('appearance')}>Fondo y contorno</button>
          </div>
          <div className="tool-options" key={toolSection}>
          {toolSection === 'frame' ? <>
          <label>Formato del logo<select value={settings.aspect} disabled={busy} onChange={(event) => edit({ aspect: event.target.value, x: 0, y: 0 })}><option value="auto">Automático</option><option value="square">Cuadrado</option><option value="wide">Horizontal</option><option value="tall">Vertical</option></select></label>
          <Range label="Zoom" value={Math.round(settings.zoom * 100)} min={50} max={300} step={1} suffix="%" disabled={busy} onChange={(value) => edit({ zoom: value / 100, trim: false })} />
          <Range label="Rotación" value={settings.rotation} min={-180} max={180} step={1} suffix="°" disabled={busy} onChange={(rotation) => edit({ rotation })} />
          <div><label className="check"><input type="checkbox" checked={settings.trim} disabled={busy || settings.aspect !== 'auto'} onChange={(event) => edit({ trim: event.target.checked })} /> Recortar márgenes transparentes</label><small>Al desactivarlo se conserva el encuadre, incluida la posición y el zoom.</small></div>
          </> : <>
          <button type="button" className="background-tool" aria-pressed={settings.removeBg} disabled={busy} onClick={toggleBackground}><RiEraserLine /><span><strong>{settings.removeBg ? 'Fondo eliminado' : 'Quitar fondo'}</strong><small>{settings.removeBg ? 'Pulsa para recuperar el fondo' : 'Detecta el fondo del logo automáticamente'}</small></span></button>
          <div className="section"><label className="check"><input type="checkbox" checked={settings.border} disabled={busy} onChange={(event) => edit({ border: event.target.checked })} /> Contorno del logo</label>{settings.border && <><label className="color-row">Color del borde<input type="color" value={settings.borderColor} disabled={busy} onChange={(event) => edit({ borderColor: event.target.value })} /></label><Range label="Grosor" value={settings.borderWidth} min={1} max={36} step={1} suffix="px" disabled={busy} onChange={(borderWidth) => edit({ borderWidth })} /></>}</div>
          <div className="section"><label className="check"><input type="checkbox" checked={settings.fill} disabled={busy} onChange={(event) => edit({ fill: event.target.checked })} /> Rellenar huecos interiores</label>{settings.fill && <label className="color-row">Color de relleno<input type="color" value={settings.fillColor} disabled={busy} onChange={(event) => edit({ fillColor: event.target.value })} /></label>}</div>
          </>}
          </div>
        </section>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button type="button" className="primary" disabled={busy || !image} onClick={confirm}>Aplicar ajustes</button></footer>
    </EditorDialog>
  );
}

function Range({ label, value, min, max, step, suffix, disabled, onChange }) {
  return <label className="range"><span>{label}<output aria-hidden="true">{value}{suffix}</output></span><input aria-label={label} aria-valuetext={`${value}${suffix}`} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(event) => onChange(event.target.valueAsNumber)} /></label>;
}

const EditorDialog = styled.dialog`
  position: fixed; inset: 0; margin: auto; width: min(860px, calc(100% - 24px)); height:min(640px, calc(100dvh - 24px)); max-height: calc(100dvh - 24px); padding: 0; border: 1px solid ${({ theme }) => theme.color2}; border-radius: 16px; background: ${({ theme }) => theme.bgcards}; color: ${({ theme }) => theme.text}; box-shadow: 0 16px 50px #0005; overflow: hidden;
  &[open] { display:flex; flex-direction:column; }
  &::backdrop { background: #071018b8; }
  header, footer { display:flex; flex-shrink:0; gap:12px; align-items:center; justify-content:space-between; padding:16px 20px; }
  header { border-bottom:1px solid ${({ theme }) => theme.color2}; } footer { border-top:1px solid ${({ theme }) => theme.color2}; justify-content:flex-end; }
  h2 { font-size:1.2rem; margin:0; } p { margin:4px 0 0; color:${({ theme }) => theme.colorSubtitle}; font-size:.85rem; }
  button, select, input { font:inherit; } button { background:${({ theme }) => theme.bg3}; color:${({ theme }) => theme.text}; border:1px solid ${({ theme }) => theme.color2}; border-radius:9px; min-height:40px; padding:8px 12px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:6px; font-weight:600; font-size:.82rem; transition:transform 140ms cubic-bezier(.23,1,.32,1), background 160ms ease; }
  button:active:not(:disabled) { transform:scale(.97); } button:disabled { opacity:.5; cursor:not-allowed; } button:focus-visible, select:focus-visible, input:focus-visible, canvas:focus-visible { outline:2px solid #1cb0f6; outline-offset:2px; }
  button[aria-pressed='true'] { border-color:#1cb0f6; background:${({ theme }) => theme.bg6}; } .primary { background:#1cb0f6; color:#08202b; border-color:#1cb0f6; } .icon { font-size:1.1rem; min-width:40px; }
  .editor-body { flex:1; display:grid; grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr); grid-template-rows:minmax(0,1fr); align-items:start; gap:20px; padding:20px; min-height:0; overflow:hidden; }
  .image-panel { min-width:0; min-height:0; align-self:stretch; display:flex; flex-direction:column; align-items:stretch; gap:10px; } .backgrounds,.image-actions { display:flex; flex:none; flex-wrap:wrap; gap:6px; justify-content:center; } .swatch { flex:1; padding:6px; font-size:.72rem; } .swatch span { width:15px; height:15px; border:1px solid #777; border-radius:4px; }
  .artboard { position:relative; flex:1; min-height:0; width:100%; display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr); place-items:center; padding:16px; border-radius:12px; background:${({ theme }) => theme.bgtotal}; overflow:hidden; }
  .artboard[data-transparent='true'][data-checker-tone='light'] { background:#c8d1da; }
  .artboard[data-transparent='true'][data-checker-tone='dark'] { background:#18212b; }
  .crop-frame,.checker-swatch { --checker-light:#f6f8fa; --checker-dark:#d5dde5; background-color:var(--checker-light); background-image:conic-gradient(var(--checker-dark) 25%,var(--checker-light) 0 50%,var(--checker-dark) 0 75%,var(--checker-light) 0); }
  .artboard[data-checker-tone='dark'] .crop-frame,.checker-swatch.dark { --checker-light:#475360; --checker-dark:#303b48; }
  .artboard[data-transparent='true'][data-compare='true'] { background:conic-gradient(#d5dde5 25%,#f6f8fa 0 50%,#d5dde5 0 75%,#f6f8fa 0); background-size:18px 18px; }
  .artboard[data-transparent='true'][data-compare='true'][data-checker-tone='dark'] { background:conic-gradient(#303b48 25%,#475360 0 50%,#303b48 0 75%,#475360 0); background-size:18px 18px; }
  .checker-swatch { background-size:8px 8px; }
  .crop-frame { position:relative; min-width:0; min-height:0; background-size:18px 18px; box-shadow:0 0 0 1px #111827,0 0 0 2px #ffffffd9,0 5px 18px #0002; }
  .crop-frame canvas { display:block; width:100%; height:100%; touch-action:none; cursor:grab; }
  .crop-frame canvas:active { cursor:grabbing; }
  .crop-guides,.crop-grid { position:absolute; inset:0; pointer-events:none; }
  .crop-grid i { position:absolute; background:#ffffff91; }
  .crop-grid .vertical { top:0; bottom:0; width:1px; box-shadow:1px 0 #12202b55; }
  .crop-grid .horizontal { left:0; right:0; height:1px; box-shadow:0 1px #12202b55; }
  .crop-grid .vertical.first { left:33.333%; } .crop-grid .vertical.second { left:66.667%; }
  .crop-grid .horizontal.first { top:33.333%; } .crop-grid .horizontal.second { top:66.667%; }
  .crop-corner { position:absolute; width:15px; height:15px; border:2px solid #00e4c0; filter:drop-shadow(0 0 1px #07141f); }
  .crop-corner.top-left { top:-1px; left:-1px; border-width:2px 0 0 2px; }
  .crop-corner.top-right { top:-1px; right:-1px; border-width:2px 2px 0 0; }
  .crop-corner.bottom-left { bottom:-1px; left:-1px; border-width:0 0 2px 2px; }
  .crop-corner.bottom-right { bottom:-1px; right:-1px; border-width:0 2px 2px 0; }
  .center-guide { position:absolute; z-index:1; opacity:0; background:#00f5d4; box-shadow:0 0 0 1px #06483d,0 0 7px #00e5c5b0; transition:opacity 120ms ease; }
  .center-guide[data-active='true'] { opacity:1; }
  .center-guide.vertical { top:0; bottom:0; left:50%; width:2px; transform:translateX(-50%); }
  .center-guide.horizontal { left:0; right:0; top:50%; height:2px; transform:translateY(-50%); }
  .artboard img { position:absolute; inset:0; margin:auto; max-width:90%; max-height:90%; object-fit:contain; }
  .image-actions .grid-toggle { flex:none; width:40px; padding:6px; font-size:1.06rem; }
  .processing { position:absolute; inset:0; display:flex; flex-direction:column; gap:10px; align-items:center; justify-content:center; background:#0710189e; color:#fff; font-weight:700; }
  .controls { display:flex; flex-direction:column; gap:10px; min-width:0; min-height:0; max-height:100%; align-self:stretch; } .controls label { font-weight:600; font-size:.85rem; } select { width:100%; min-height:40px; margin-top:5px; background:${({ theme }) => theme.bgtotal}; color:inherit; border:1px solid ${({ theme }) => theme.color2}; border-radius:8px; padding:6px 8px; }
  .tool-tabs { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:4px; padding:3px; background:${({ theme }) => theme.bgtotal}; border-radius:10px; flex:none; }
  .tool-tabs button { min-width:0; border-color:transparent; background:transparent; padding:6px; }
  .tool-tabs button[aria-pressed='true'] { background:${({ theme }) => theme.bgcards}; border-color:${({ theme }) => theme.color2}; color:${({ theme }) => theme.tournamentDashboard?.hero?.accentStrong || theme.text}; }
  .tool-options { display:flex; flex-direction:column; gap:12px; overflow-y:auto; overscroll-behavior:contain; min-height:0; padding:2px 3px 5px; animation:logo-tools-in 180ms cubic-bezier(.23,1,.32,1); }
  .tool-options > * { flex-shrink:0; }
  .range { display:flex; flex-direction:column; gap:5px; } .range span { display:flex; justify-content:space-between; } input[type='range'] { accent-color:#1cb0f6; width:100%; } input[type='checkbox'] { accent-color:#1cb0f6; width:18px; height:18px; } input[type='color'] { width:44px; height:36px; border:1px solid ${({ theme }) => theme.color2}; border-radius:7px; background:transparent; }
  .check,.color-row { display:flex; align-items:center; gap:8px; min-height:36px; } .color-row { justify-content:space-between; } .section { border-top:1px solid ${({ theme }) => theme.color2}; padding-top:6px; } .background-tool { justify-content:flex-start; text-align:left; padding:10px; } .background-tool svg { font-size:1.3rem; flex:none; } small { color:${({ theme }) => theme.colorSubtitle}; font-size:.74rem; display:block; font-weight:400; } .error { margin:0 20px 12px; color:${({ theme }) => theme.text}; font-weight:600; }
  @keyframes logo-tools-in { from { opacity:.7; transform:translateY(4px); } to { opacity:1; transform:translateY(0); } }
  @media(max-width:680px) {
    height:calc(100dvh - 24px);
    .editor-body { flex:1; grid-template-columns:1fr; grid-template-rows:auto minmax(0,1fr); gap:12px; padding:12px; }
    .image-panel { gap:6px; align-self:start; }
    .artboard { flex:none; height:clamp(100px, 26dvh, 250px); padding:12px; }
    .backgrounds,.image-actions { gap:4px; flex-wrap:nowrap; }
    .backgrounds button,.image-actions button { min-height:34px; padding:5px 7px; font-size:.71rem; }
    .image-actions button { flex:1; }
    .image-actions .grid-toggle { width:34px; }
    .swatch span { width:12px; height:12px; flex:none; }
    .drag-hint { text-align:center; }
    header,footer { padding:10px 12px; }
    footer button { flex:1; }
  }
  @media(max-height:540px) { .drag-hint { display:none; } .artboard { max-height:37dvh; } }
  @media(max-width:380px) { .swatch span { display:none; } }
  @media(prefers-reduced-motion:reduce) { button,.center-guide { transition:none; } .tool-options { animation:none; } }
`;
