import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled, { useTheme } from 'styled-components';
import { RiAddLine, RiArrowDownSLine, RiArrowUpSLine, RiCloseLine, RiDeleteBinLine, RiDraggable, RiEditLine, RiImageAddLine, RiShakeHandsLine, RiFullscreenLine, RiCheckLine, RiMore2Line, RiLayout2Line, RiFolderImageLine, RiPaletteLine } from 'react-icons/ri';
import SponsorLogoEditor from '../../../moleculas/SponsorLogoEditor';
import SponsorSettingsControls, { SponsorVisibilityControl } from '../torneos/exports/shared/SponsorSettingsControls';
import StandingsExportLayout from '../torneos/exports/standings/StandingsExportLayout';
import GoleadoresExportLayout from '../torneos/exports/goleadores/GoleadoresExportLayout';
import ExportSponsorBar from '../torneos/exports/shared/ExportSponsorBar';
import { getStandingsExportAppearance } from '../torneos/exports/standings/standingsExportStyles';
import { deleteLeagueSponsor, downloadSponsorFile, loadLeagueSponsors, reorderLeagueSponsors, saveLeagueSponsor, saveLeagueSponsorSettings, validateSponsorFile } from '../../../../services/sponsors';
import { getSponsorBandMetrics, getSponsorBands, getSponsorLayoutError, normalizeSponsorSettings, SPONSOR_EXPORT_TYPES } from '../../../../utils/sponsorSettings';
import { notify } from '../../../../lib/notifications/notify';

const exampleTeams = ['Deportivo Norte', 'Atlético Central', 'Unión FC', 'Real del Valle', 'Sporting Sur', 'Estrella FC'];
const exampleStandings = exampleTeams.map((name, index) => ({ id: index, nombre: name, pj: 10, g: 8 - index, e: 1, p: index + 1, gf: 26 - index * 2, gc: 10 + index, dg: 16 - index * 3, pts: 25 - index * 3, partidosPendientes: 0 }));
const exampleScorers = ['Mateo García', 'Luis Romero', 'Daniel Cruz', 'Diego Ruiz', 'Juan Torres'].map((name, index) => ({ id: index, first_name: name.split(' ')[0], last_name: name.split(' ')[1], team_name: exampleTeams[index], goals: 12 - index * 2 }));
const exportLabels = { standings: 'Tabla general', goleadores: 'Goleadores' };

export function LigaSponsorsTab({ active = true, league }) {
  const leagueId = league.id;
  const theme = useTheme();
  const [sponsors, setSponsors] = useState([]);
  const [settings, setSettings] = useState({});
  const [savedSettings, setSavedSettings] = useState({});
  const [exportType, setExportType] = useState('standings');
  const [workspaceMode, setWorkspaceMode] = useState('compose');
  const [configSection, setConfigSection] = useState('distribution');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [dragged, setDragged] = useState(null);
  const [expandedSponsorId, setExpandedSponsorId] = useState(null);
  const [darkPreview, setDarkPreview] = useState(theme.bodyRgba === '32,32,32');
  const [story, setStory] = useState(false);
  const [previewMode, setPreviewMode] = useState('bars');
  const [expandedPreview, setExpandedPreview] = useState(false);
  const formPosition = useRef(null);

  const load = useCallback(async (signal) => {
    setLoading(true); setError('');
    try {
      const result = await loadLeagueSponsors(leagueId, { signal });
      if (signal?.aborted) return;
      setSponsors(result.sponsors); setSettings(result.settings); setSavedSettings(result.settings); setLoaded(true);
    } catch (failure) {
      if (!signal?.aborted) setError(failure.message || 'No se pudieron cargar los patrocinadores.');
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [leagueId]);
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, [load]);
  useEffect(() => {
    if (form) formPosition.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [form]);

  const currentSettings = normalizeSponsorSettings(settings[exportType]);
  const dirtyTypes = SPONSOR_EXPORT_TYPES.filter((type) => JSON.stringify(normalizeSponsorSettings(settings[type])) !== JSON.stringify(normalizeSponsorSettings(savedSettings[type])));
  const bands = getSponsorBands(sponsors, currentSettings);
  const layoutError = getSponsorLayoutError(bands);

  const changeSettings = (value) => setSettings((current) => ({ ...current, [exportType]: value }));
  const openSponsorForm = (sponsor = null) => {
    setForm({ sponsor, returnTo: workspaceMode });
    setWorkspaceMode('library');
  };
  const closeSponsorForm = () => {
    setWorkspaceMode(form?.returnTo || 'library');
    setForm(null);
  };

  const saveSettings = async () => {
    setBusy(true); setError('');
    try {
      const results = await Promise.allSettled(dirtyTypes.map((type) => saveLeagueSponsorSettings(leagueId, type, normalizeSponsorSettings(settings[type]))));
      const saved = {};
      const failed = [];
      results.forEach((result, index) => {
        const type = dirtyTypes[index];
        if (result.status === 'fulfilled') saved[type] = result.value;
        else failed.push(exportLabels[type]);
      });
      setSavedSettings((current) => ({ ...current, ...saved }));
      if (failed.length) {
        const message = `No se pudo guardar ${failed.join(' y ')}. Inténtalo de nuevo.`;
        setError(message);
        notify.error(message);
      }
      else notify.success('Configuración de patrocinadores guardada.');
    } catch (failure) { setError(failure.message || 'No se pudo guardar la configuración.'); }
    finally { setBusy(false); }
  };

  const saveSponsor = async (draft, image) => {
    const previous = form.sponsor;
    const saved = await saveLeagueSponsor(leagueId, previous, { ...draft, sort_order: Math.max(-1, ...sponsors.map((item) => item.sort_order)) + 1 }, image);
    setSponsors((current) => previous ? current.map((item) => item.id === saved.id ? saved : item) : [...current, saved]);
    if (!previous && sponsors.length === 0 && !savedSettings[exportType] && !settings[exportType]) {
      changeSettings({ ...currentSettings, enabled: true });
    }
    closeSponsorForm();
    notify.success(previous ? 'Patrocinador actualizado.' : 'Patrocinador agregado.');
  };

  const toggleSponsor = async (sponsor) => {
    setBusy(true); setError('');
    try {
      const saved = await saveLeagueSponsor(leagueId, sponsor, { ...sponsor, active: !sponsor.active });
      setSponsors((current) => current.map((item) => item.id === saved.id ? saved : item));
    } catch (failure) { setError(failure.message || 'No se pudo actualizar el patrocinador.'); }
    finally { setBusy(false); }
  };

  const removeSponsor = async (sponsor) => {
    setBusy(true); setError('');
    try {
      await deleteLeagueSponsor(leagueId, sponsor);
      setSponsors((current) => current.filter((item) => item.id !== sponsor.id));
      setDeleteId(null); notify.success('Patrocinador eliminado.');
    } catch (failure) { setError(failure.message || 'No se pudo eliminar el patrocinador.'); }
    finally { setBusy(false); }
  };

  const moveSponsor = async (from, to) => {
    if (busy || from === to || from < 0 || to < 0 || to >= sponsors.length) return;
    setBusy(true); setError('');
    const ordered = [...sponsors];
    ordered.splice(to, 0, ordered.splice(from, 1)[0]);
    try {
      await reorderLeagueSponsors(leagueId, ordered.map((item) => item.id));
      setSponsors(ordered.map((item, index) => ({ ...item, sort_order: index })));
    } catch (failure) { setError(failure.message || 'No se pudo cambiar el orden.'); }
    finally { setBusy(false); setDragged(null); }
  };

  if (!active) return null;

  return (
    <Workspace $hasDrafts={Boolean(dirtyTypes.length && !form)}>
      <header className="heading">
        <div><h2>Patrocinadores</h2><p>Personaliza los logos en las publicaciones de tu liga.</p></div>
        <button type="button" aria-label="Agregar patrocinador" className={workspaceMode === 'library' || !sponsors.length ? 'primary' : 'secondary'} disabled={!loaded || busy || Boolean(form)} onClick={() => openSponsorForm()}><RiAddLine /> Agregar<span className="add-label"> patrocinador</span></button>
      </header>
      {error && <div className="error" role="alert">{error} {!loaded && <button type="button" onClick={() => load()}>Reintentar</button>}</div>}
      {loading ? <div className="loading" role="status">Cargando patrocinadores…</div> : loaded && <>
        <div className="workspace-navigation">
          <div className="workspace-tabs" role="group" aria-label="Área de patrocinadores">
            <button type="button" aria-pressed={workspaceMode === 'compose'} disabled={!!form} onClick={() => setWorkspaceMode('compose')}><RiLayout2Line /> Configurar barras</button>
            <button type="button" aria-pressed={workspaceMode === 'library'} disabled={!!form} onClick={() => setWorkspaceMode('library')}><RiFolderImageLine /> Biblioteca <span>{sponsors.length}</span></button>
          </div>
          <div className={`save-state ${dirtyTypes.length && !form ? 'has-drafts' : ''}`}>
            <span className={dirtyTypes.length ? 'pending' : 'saved'} role="status">{dirtyTypes.length ? `${dirtyTypes.length === 2 ? '2 exportaciones' : exportLabels[dirtyTypes[0]]} · Sin guardar` : <><RiCheckLine /> Guardado</>}</span>
            <button type="button" className="primary" disabled={busy || !!form || !dirtyTypes.length} onClick={saveSettings}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
          </div>
        </div>
        {workspaceMode === 'compose' ? <section className="compose-workspace">
          <div className="editor-toolbar">
            <div className="segmented export-types" role="group" aria-label="Tipo de exportación">
              {SPONSOR_EXPORT_TYPES.map((type) => <button type="button" key={type} aria-label={exportLabels[type]} aria-pressed={exportType === type} onClick={() => setExportType(type)} disabled={busy}>{exportLabels[type]}{dirtyTypes.includes(type) && <span className="pending-dot" aria-hidden="true" />}</button>)}
            </div>
            <SponsorVisibilityControl enabled={currentSettings.enabled} disabled={busy} onChange={(enabled) => changeSettings({ ...currentSettings, enabled })} />
          </div>
          <div className="compose-grid">
            <section className="panel preview-panel" data-preview-mode={previewMode}>
              <div className="panel-heading"><h3>Vista previa</h3><span>{exportLabels[exportType]}</span></div>
              <div className="preview-toolbar">
                <div className="segmented" role="group" aria-label="Contenido de la vista previa">
                  <button type="button" aria-pressed={previewMode === 'bars'} onClick={() => setPreviewMode('bars')}>Barras</button>
                  <button type="button" aria-pressed={previewMode === 'image'} onClick={() => setPreviewMode('image')}>Imagen completa</button>
                </div>
                <div className="segmented theme-options" role="group" aria-label="Tema de la vista previa"><button type="button" aria-pressed={!darkPreview} onClick={() => setDarkPreview(false)}>Claro</button><button type="button" aria-pressed={darkPreview} onClick={() => setDarkPreview(true)}>Oscuro</button></div>
              </div>
              <div className="preview-content" key={previewMode}>
                {previewMode === 'image' ? <>
                  <div className="preview-image-options"><span>Datos de ejemplo</span><div className="segmented" role="group" aria-label="Formato de la vista previa"><button type="button" aria-pressed={!story} onClick={() => setStory(false)}>Post</button><button type="button" aria-pressed={story} onClick={() => setStory(true)}>Historia</button></div></div>
                  <SponsorPreview league={league} exportType={exportType} dark={darkPreview} story={story} bands={bands} />
                </> : <>
                  <SponsorBarsPreview league={league} dark={darkPreview} story={story} bands={bands} />
                  {!!(bands.top.length || bands.bottom.length) && <button type="button" className="expand-bars" onClick={() => setExpandedPreview(true)}><RiFullscreenLine /> Ampliar barras</button>}
                </>}
              </div>
              {layoutError && <p className="error" role="alert">{layoutError}</p>}
            </section>
            <section className="panel inspector-panel">
              <div className="segmented inspector-tabs" role="group" aria-label="Configuración de las barras">
                <button type="button" aria-pressed={configSection === 'distribution'} onClick={() => setConfigSection('distribution')}><RiLayout2Line /> Distribución</button>
                <button type="button" aria-pressed={configSection === 'appearance'} onClick={() => setConfigSection('appearance')}><RiPaletteLine /> Apariencia</button>
              </div>
              <div className="inspector-content" key={configSection}>
                <SponsorSettingsControls value={currentSettings} sponsors={sponsors} disabled={busy} section={configSection} onChange={changeSettings} onEditSponsor={openSponsorForm} onOrderSponsors={() => setWorkspaceMode('library')} />
              </div>
            </section>
          </div>
        </section> : <section className="panel library">
          <div className="panel-heading"><div><h3>Biblioteca de logos</h3><p>El orden de esta lista se usa en las barras.</p></div><span>{sponsors.filter((item) => item.active).length} activos · {sponsors.length} en total</span></div>
          {form && <div className="form-position" ref={formPosition}><SponsorForm key={form.sponsor?.id || 'new'} sponsor={form.sponsor} leagueColor={league.primary_color} onSave={saveSponsor} onClose={closeSponsorForm} /></div>}
          {!sponsors.length && !form && <div className="empty"><div><RiShakeHandsLine /></div><strong>Agrega tu primer patrocinador</strong><p>Carga un logo para poder incluirlo en tus barras.</p><button type="button" onClick={() => openSponsorForm()}><RiAddLine /> Agregar logo</button></div>}
          {sponsors.map((sponsor, index) => <article key={sponsor.id} className={`sponsor-row ${dragged === sponsor.id ? 'dragging' : ''}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (dragged) moveSponsor(sponsors.findIndex((item) => item.id === dragged), index); }}>
            <button className="drag-handle" type="button" draggable={!busy && !form} disabled={busy || !!form} aria-label={`Arrastrar ${sponsor.name} para reordenar`} title="Arrastrar para reordenar" onDragStart={(event) => { setDragged(sponsor.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', sponsor.id); }} onDragEnd={() => setDragged(null)}><RiDraggable /></button>
            <div className="logo-thumbnail" style={{ backgroundColor: sponsor.tile_color || undefined }}>{sponsor.imageSrc ? <img src={sponsor.imageSrc} alt={`Logo de ${sponsor.name}`} /> : <RiShakeHandsLine />}</div>
            <div className="sponsor-copy"><strong>{sponsor.name}</strong><small>{sponsor.active ? 'Activo' : 'Oculto'} · {Math.round(Number(sponsor.display_scale) * 100)}%</small></div>
            <label className="library-status"><span>Activo</span><input type="checkbox" role="switch" aria-label={`Mostrar ${sponsor.name}`} checked={sponsor.active} disabled={busy || !!form} onChange={() => toggleSponsor(sponsor)} /></label>
            <div className="row-actions">
              <button type="button" aria-label={`Editar ${sponsor.name}`} disabled={busy || !!form} onClick={() => openSponsorForm(sponsor)}><RiEditLine /> <span>Editar</span></button>
              <button type="button" className="icon" aria-label={`Más opciones de ${sponsor.name}`} aria-expanded={expandedSponsorId === sponsor.id} disabled={busy || !!form} onClick={() => setExpandedSponsorId((id) => id === sponsor.id ? null : sponsor.id)}><RiMore2Line /></button>
            </div>
            {expandedSponsorId === sponsor.id && <div className="row-details">
              <button type="button" aria-label={`Subir ${sponsor.name}`} disabled={busy || !!form || index === 0} onClick={() => moveSponsor(index, index - 1)}><RiArrowUpSLine /> Subir</button>
              <button type="button" aria-label={`Bajar ${sponsor.name}`} disabled={busy || !!form || index === sponsors.length - 1} onClick={() => moveSponsor(index, index + 1)}><RiArrowDownSLine /> Bajar</button>
              <button type="button" className="danger" aria-label={`Eliminar ${sponsor.name}`} disabled={busy || !!form} onClick={() => setDeleteId(sponsor.id)}><RiDeleteBinLine /> Eliminar</button>
            </div>}
            {deleteId === sponsor.id && <div className="delete-confirm"><span>¿Eliminar a {sponsor.name}?</span><button type="button" onClick={() => setDeleteId(null)} disabled={busy}>Cancelar</button><button type="button" className="danger" onClick={() => removeSponsor(sponsor)} disabled={busy}>Eliminar</button></div>}
          </article>)}
        </section>}
      </>}
      {expandedPreview && <ExpandedBarsPreview league={league} dark={darkPreview} story={story} bands={bands} onClose={() => setExpandedPreview(false)} />}
    </Workspace>
  );
}

function SponsorBarsPreview({ league, dark, story, bands }) {
  const area = useRef(null);
  const [width, setWidth] = useState(320);
  const barWidth = bands.settings.edgeToEdge ? 1080 : 1080 - (story ? 80 : 100);
  const scale = Math.min(width / barWidth, 1);
  const { page } = getStandingsExportAppearance({
    themeMode: dark ? 'dark' : 'light', tableDesign: 'classic', backgroundDesign: 'solid',
    leagueColors: league.primary_color ? { primary: league.primary_color, secondary: league.secondary_color } : null,
  });

  useEffect(() => {
    const element = area.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(1, entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const positions = [
    ...(bands.settings.position !== 'bottom' ? [{ position: 'top', label: 'Barra superior', sponsors: bands.top }] : []),
    ...(bands.settings.position !== 'top' ? [{ position: 'bottom', label: 'Barra inferior', sponsors: bands.bottom }] : []),
  ];

  return (
    <BarsPreviewSurface ref={area} data-sponsor-bars-preview>
      {!bands.settings.enabled ? <div className="bar-empty">Activa los patrocinadores para visualizar las barras.</div> : positions.map(({ position, label, sponsors }) => {
        const { height, rows } = getSponsorBandMetrics(sponsors, bands.settings);
        return <div key={position} className="bar-preview-item">
          <div className="bar-preview-heading"><strong>{label}</strong><span>{sponsors.length} {sponsors.length === 1 ? 'logo' : 'logos'}{rows > 0 ? ` · ${rows} ${rows === 1 ? 'fila' : 'filas'}` : ''}</span></div>
          {height ? <div className="bar-frame" style={{ background: page.bg, width: barWidth * scale, height: height * scale }}>
            <div style={{ width: barWidth, height, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
              <ExportSponsorBar position={position} sponsors={sponsors} settings={bands.settings} page={page} isDark={dark} />
            </div>
          </div> : <div className="bar-empty">Selecciona los logos de esta barra en la distribución.</div>}
        </div>;
      })}
    </BarsPreviewSurface>
  );
}

function ExpandedBarsPreview({ league, dark, story, bands, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return undefined;
    if (!element.open) element.showModal();
    return () => {
      if (element.open) element.close();
    };
  }, []);
  return <BarsPreviewDialog ref={dialog} aria-labelledby="sponsor-expanded-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header><div><h3 id="sponsor-expanded-title">Vista previa de las barras</h3><p>Revisa la distribución y el espacio entre cada logo.</p></div><button type="button" onClick={onClose} aria-label="Cerrar vista previa"><RiCloseLine /></button></header>
    <SponsorBarsPreview league={league} dark={dark} story={story} bands={bands} />
  </BarsPreviewDialog>;
}

const BarsPreviewSurface = styled.div`
  min-width:0; display:flex; flex-direction:column; gap:16px; width:100%;
  .bar-preview-item { min-width:0; display:flex; flex-direction:column; gap:7px; }
  .bar-preview-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:.8rem; }
  .bar-preview-heading span { font-size:.72rem; color:${({ theme }) => theme.colorSubtitle}; }
  .bar-frame { overflow:hidden; border-radius:8px; max-width:100%; outline:1px solid ${({ theme }) => theme.color2}; }
  .bar-empty { padding:16px 12px; background:${({ theme }) => theme.bgtotal}; border:1px dashed ${({ theme }) => theme.color2}; border-radius:8px; text-align:center; font-size:.78rem; color:${({ theme }) => theme.colorSubtitle}; }
`;

const BarsPreviewDialog = styled.dialog`
  position:fixed; inset:0; margin:auto; width:min(1040px, calc(100% - 24px)); max-height:calc(100dvh - 24px);
  padding:20px; border:1px solid ${({ theme }) => theme.color2}; border-radius:16px; background:${({ theme }) => theme.bgcards}; color:${({ theme }) => theme.text};
  &::backdrop { background:#071018b8; }
  &[open] { display:flex; flex-direction:column; gap:20px; }
  header { display:flex; align-items:center; justify-content:space-between; gap:12px; }
  h3 { font-size:1.05rem; margin:0; } p { font-size:.8rem; color:${({ theme }) => theme.colorSubtitle}; margin:4px 0 0; }
  header button { width:40px; min-width:40px; height:40px; border:1px solid ${({ theme }) => theme.color2}; border-radius:8px; background:${({ theme }) => theme.bg3}; color:inherit; font-size:1.1rem; cursor:pointer; display:grid; place-items:center; }
  header button:focus-visible { outline:2px solid #1cb0f6; outline-offset:2px; }
  @media(max-width:580px) { padding:14px; }
`;

function SponsorPreview({ league, exportType, dark, story, bands }) {
  const area = useRef(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const element = area.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.min(story ? 370 : 460, entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [story]);
  const scale = width / 1080;
  const Layout = exportType === 'standings' ? StandingsExportLayout : GoleadoresExportLayout;
  const height = story ? 1920 : 1350;
  return <div className="preview-stage" ref={area}><div style={{ width, height: height * scale, overflow: 'hidden', borderRadius: 8 }}><div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: 1080, height }}><Layout tablaGeneral={exampleStandings} goleadores={exampleScorers} torneo={{ name: 'Torneo de liga' }} config={{}} metaInfo={{ league: league.name, division: 'División', leagueLogo: league.logo_url, lastJornada: 'Jornada 10' }} leagueColors={league.primary_color ? { primary: league.primary_color, secondary: league.secondary_color } : null} themeMode={dark ? 'dark' : 'light'} layoutMode={story ? 'mobile' : 'desktop'} sponsorBands={bands} showGeneratedDate={false} /></div></div></div>;
}

function SponsorForm({ sponsor, leagueColor, onSave, onClose }) {
  const [draft, setDraft] = useState(() => ({ name: sponsor?.name || '', active: sponsor?.active ?? true, display_scale: Number(sponsor?.display_scale) || 1, tile_color: sponsor?.tile_color || null }));
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState('');
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const change = (patch) => setDraft((current) => ({ ...current, ...patch }));
  const pickFile = useCallback((file) => {
    if (!file) return;
    try { validateSponsorFile(file); setError(''); setEditor({ original: file, settings: {} }); }
    catch (failure) { setError(failure.message); }
  }, []);
  useEffect(() => {
    if (busy || editor) return;
    const handlePaste = (event) => {
      const clipboard = event.clipboardData;
      if (!clipboard) return;
      const file = Array.from(clipboard.files || []).find((item) => item.type.startsWith('image/'))
        || Array.from(clipboard.items || []).find((item) => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile();
      if (!file) return;
      event.preventDefault();
      pickFile(file);
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [busy, editor, pickFile]);
  const editLogo = async () => {
    if (image) { setEditor({ original: image.original, cutout: image.cutout, settings: image.settings }); return; }
    if (!sponsor) { fileInput.current.click(); return; }
    setBusy(true); setError('');
    try {
      const [original, cutout] = await Promise.all([downloadSponsorFile(sponsor.original_path), downloadSponsorFile(sponsor.cutout_path)]);
      setEditor({ original, cutout, settings: sponsor.edit_settings });
    } catch (failure) { setError(failure.message || 'No se pudo cargar el logo original.'); }
    finally { setBusy(false); }
  };
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onSave(draft, image); }
    catch (failure) { setError(failure.message || 'No se pudo guardar el patrocinador.'); setBusy(false); }
  };
  return <form className="sponsor-form" onSubmit={submit}>
    <h4>{sponsor ? 'Editar patrocinador' : 'Nuevo patrocinador'}</h4>
    <div className="form-grid"><div className="form-logo"><button type="button" className="upload" onClick={() => fileInput.current.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (!busy && !editor) pickFile(event.dataTransfer.files[0]); }} disabled={busy} aria-label="Cargar logo del patrocinador">{preview || sponsor?.imageSrc ? <><span className="form-tile" style={{ backgroundColor: draft.tile_color || undefined }}><img src={preview || sponsor.imageSrc} alt="Logo seleccionado" style={{ width: `${draft.display_scale / 1.5 * 100}%`, height: `${draft.display_scale / 1.5 * 100}%` }} /></span><small>Cambiar archivo</small></> : <><RiImageAddLine /><span>Cargar logo</span><small>PNG, JPG o WebP · 5 MB</small></>}<small className="paste-hint">Pegar con Ctrl/Cmd + V</small></button><input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => { pickFile(event.target.files[0]); event.target.value = ''; }} />{(image || sponsor) && <button type="button" onClick={editLogo} disabled={busy}><RiEditLine /> Editar logo</button>}</div>
      <div className="form-fields"><label>Nombre<input required type="text" value={draft.name} maxLength={100} placeholder="Nombre de la marca" onChange={(event) => change({ name: event.target.value })} disabled={busy} /></label><label className="range"><span>Tamaño en la barra <output>{Math.round(draft.display_scale * 100)}%</output></span><input type="range" min="0.5" max="1.5" step="0.05" value={draft.display_scale} onChange={(event) => change({ display_scale: event.target.valueAsNumber })} disabled={busy} /></label><label className="color-field"><input type="checkbox" checked={!!draft.tile_color} onChange={(event) => change({ tile_color: event.target.checked ? '#ffffff' : null })} disabled={busy} /> Fondo individual {draft.tile_color && <input type="color" aria-label="Color del fondo individual" value={draft.tile_color} onChange={(event) => change({ tile_color: event.target.value })} disabled={busy} />}</label></div>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="form-actions"><button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="primary" disabled={busy || !draft.name.trim() || (!sponsor && !image)}>{busy ? 'Guardando…' : 'Guardar patrocinador'}</button></div>
    {editor && <SponsorLogoEditor original={editor.original} cutout={editor.cutout} initialSettings={editor.settings} leagueColor={leagueColor} onClose={() => setEditor(null)} onConfirm={(result) => { setImage(result); setPreview(URL.createObjectURL(result.processed)); setEditor(null); }} />}
  </form>;
}

const Workspace = styled.div`
  width:100%; max-width:1120px; min-width:0; color:${({ theme }) => theme.text};
  display:flex; flex-direction:column; gap:14px; padding-bottom:28px;
  h2,h3,h4,p { margin:0; }
  h2 { font-size:1.4rem; font-weight:750; letter-spacing:-.025em; }
  h3 { font-size:1rem; font-weight:700; }
  h4 { font-size:.92rem; }
  .heading { display:flex; justify-content:space-between; align-items:center; gap:12px; }
  .heading button { flex:none; white-space:nowrap; }
  .heading p,.panel-heading p { color:${({ theme }) => theme.colorSubtitle}; font-size:.8rem; margin-top:4px; }
  button { font:inherit; font-size:.82rem; font-weight:650; color:inherit; background:${({ theme }) => theme.bg3}; border:1px solid ${({ theme }) => theme.color2}; border-radius:9px; min-height:40px; padding:8px 12px; display:inline-flex; align-items:center; justify-content:center; gap:6px; cursor:pointer; transition:transform 140ms cubic-bezier(.23,1,.32,1), background 160ms ease, border-color 160ms ease; }
  button svg { flex:none; }
  button:active:not(:disabled) { transform:scale(.97); }
  button:disabled { opacity:.5; cursor:not-allowed; }
  button.primary { background:#1cb0f6; color:#08202b; border-color:#1cb0f6; font-weight:750; }
  button.secondary { background:${({ theme }) => theme.bgcards}; }
  button.icon { width:38px; min-height:38px; padding:7px; font-size:1.05rem; }
  .danger { color:${({ theme }) => theme.rojo || '#e05252'}; }
  :is(button,input):focus-visible { outline:2px solid #1cb0f6; outline-offset:2px; }
  .workspace-navigation { display:flex; align-items:center; justify-content:space-between; gap:12px; border-bottom:1px solid ${({ theme }) => theme.color2}; padding-bottom:10px; }
  .workspace-tabs { display:flex; align-items:center; gap:4px; }
  .workspace-tabs button { background:transparent; border-color:transparent; color:${({ theme }) => theme.colorSubtitle}; }
  .workspace-tabs button[aria-pressed='true'] { background:${({ theme }) => theme.bgcards}; border-color:${({ theme }) => theme.color2}; color:${({ theme }) => theme.text}; }
  .workspace-tabs button[aria-pressed='true'] svg { color:${({ theme }) => theme.tournamentDashboard?.hero?.accentStrong || theme.primary}; }
  .workspace-tabs span { font-size:.7rem; color:${({ theme }) => theme.colorSubtitle}; font-variant-numeric:tabular-nums; }
  .save-state { display:flex; align-items:center; justify-content:flex-end; gap:10px; min-width:0; }
  .save-state > span { display:flex; align-items:center; gap:4px; font-size:.73rem; color:${({ theme }) => theme.colorSubtitle}; white-space:nowrap; }
  .save-state .pending { color:${({ theme }) => theme.text}; }
  .save-state .pending::before,.pending-dot { content:''; width:7px; height:7px; border-radius:50%; background:#e8a23c; flex:none; }
  .save-state .saved svg { color:${({ theme }) => theme.tournamentDashboard?.metrics?.accent || '#2f9465'}; }
  .compose-workspace { display:flex; flex-direction:column; gap:12px; min-width:0; }
  .editor-toolbar { display:flex; align-items:center; justify-content:space-between; gap:14px; padding:10px 12px; border-radius:12px; background:${({ theme }) => theme.bgcards}; border:1px solid ${({ theme }) => theme.color2}; }
  .compose-grid { display:grid; grid-template-columns:minmax(0,1.15fr) minmax(340px,.85fr); align-items:start; gap:14px; }
  .panel { padding:16px; display:flex; flex-direction:column; gap:14px; background:${({ theme }) => theme.bgcards}; border:1px solid ${({ theme }) => theme.color2}; border-radius:14px; min-width:0; }
  .panel-heading { display:flex; justify-content:space-between; align-items:center; gap:8px; }
  .panel-heading > span { font-size:.74rem; color:${({ theme }) => theme.colorSubtitle}; text-align:right; }
  .preview-panel { position:sticky; top:104px; }
  .preview-toolbar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .preview-toolbar > .segmented:first-child { flex:1 1 230px; }
  .preview-toolbar .theme-options { flex:0 1 auto; }
  .preview-content { display:flex; flex-direction:column; align-items:stretch; min-width:0; gap:10px; padding:14px; background:${({ theme }) => theme.bgtotal}; border-radius:12px; animation:sponsor-controls-in 180ms cubic-bezier(.23,1,.32,1); }
  .preview-content .bar-frame { margin-inline:auto; }
  .expand-bars { align-self:center; background:${({ theme }) => theme.bgcards}; min-height:36px; font-size:.77rem; }
  .preview-image-options { display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; }
  .preview-image-options > span { color:${({ theme }) => theme.colorSubtitle}; font-size:.73rem; }
  .preview-stage { display:flex; justify-content:center; min-width:0; }
  .inspector-panel { gap:14px; }
  .inspector-tabs { width:100%; }
  .inspector-content { display:flex; flex-direction:column; gap:14px; min-width:0; animation:sponsor-controls-in 180ms cubic-bezier(.23,1,.32,1); }
  .segmented { display:flex; align-items:center; gap:3px; padding:3px; border-radius:10px; background:${({ theme }) => theme.bgtotal}; }
  .segmented button { min-width:0; flex:1; min-height:36px; padding:6px 10px; border-color:transparent; background:transparent; white-space:nowrap; }
  .segmented button[aria-pressed='true'] { background:${({ theme }) => theme.bgcards}; border-color:${({ theme }) => theme.color2}; color:${({ theme }) => theme.tournamentDashboard?.hero?.accentStrong || theme.text}; }
  .export-types { flex:0 1 340px; }
  .export-types button { flex:1; }
  .export-types button .pending-dot { width:6px; height:6px; }
  .library { gap:10px; }
  .library .panel-heading { padding-bottom:10px; border-bottom:1px solid ${({ theme }) => theme.color2}; }
  .library .empty { padding:36px 16px; }
  .empty { display:flex; flex-direction:column; align-items:center; text-align:center; gap:8px; background:${({ theme }) => theme.bgtotal}; border-radius:12px; }
  .empty > div { width:48px; height:48px; display:grid; place-items:center; background:${({ theme }) => theme.bg6}; border-radius:12px; color:#1cb0f6; font-size:1.5rem; }
  .empty p { font-size:.8rem; color:${({ theme }) => theme.colorSubtitle}; max-width:32ch; }
  .empty strong { font-size:.9rem; }
  .sponsor-row { display:flex; align-items:center; flex-wrap:wrap; gap:12px; border-bottom:1px solid ${({ theme }) => theme.color2}; padding:4px 0 12px; }
  .sponsor-row:last-child { border-bottom:0; padding-bottom:0; }
  .sponsor-row.dragging { opacity:.5; }
  .drag-handle { border:0; background:transparent; padding:3px; font-size:1.15rem; cursor:grab; }
  .logo-thumbnail { width:72px; height:52px; background:#e8edf0; border-radius:8px; display:flex; align-items:center; justify-content:center; flex:none; padding:6px; color:#59717e; overflow:hidden; }
  .logo-thumbnail img { display:block; width:100%; height:100%; min-width:0; min-height:0; object-fit:contain; }
  .sponsor-copy { min-width:80px; flex:1; overflow-wrap:anywhere; }
  .sponsor-copy strong,.sponsor-copy small { display:block; }
  .sponsor-copy strong { font-size:.87rem; }
  .sponsor-copy small { color:${({ theme }) => theme.colorSubtitle}; font-size:.74rem; }
  .library-status { display:flex; align-items:center; gap:6px; color:${({ theme }) => theme.colorSubtitle}; font-size:.75rem; }
  .library-status input { accent-color:#1cb0f6; width:18px; height:18px; cursor:pointer; }
  .row-actions { display:flex; gap:6px; }
  .row-details,.delete-confirm { width:100%; display:flex; justify-content:flex-end; align-items:center; gap:8px; flex-wrap:wrap; padding:8px; border-radius:8px; background:${({ theme }) => theme.bgtotal}; animation:sponsor-controls-in 170ms cubic-bezier(.23,1,.32,1); }
  .row-details button { min-height:34px; font-size:.78rem; }
  .delete-confirm span { flex:1; font-size:.8rem; }
  .form-actions { display:flex; justify-content:flex-end; gap:8px; padding-top:9px; border-top:1px solid ${({ theme }) => theme.color2}; }
  .form-position { scroll-margin-top:105px; }
  .sponsor-form { display:flex; flex-direction:column; gap:12px; padding:16px; border-radius:12px; background:${({ theme }) => theme.bgtotal}; }
  .form-grid { display:grid; grid-template-columns:160px minmax(0,1fr); gap:16px; }
  .form-logo,.form-fields { display:flex; flex-direction:column; gap:8px; min-width:0; }
  .upload { flex-direction:column; padding:8px; min-height:120px; border-style:dashed; background:${({ theme }) => theme.bgcards}; text-align:center; overflow:hidden; }
  .upload svg { font-size:1.45rem; color:#1cb0f6; }
  .form-tile { width:100%; height:100px; padding:4px; display:grid; place-items:center; border-radius:5px; }
  .form-tile img { display:block; min-width:0; min-height:0; object-fit:contain; }
  .upload small { font-size:.66rem; color:${({ theme }) => theme.colorSubtitle}; font-weight:400; }
  .upload .paste-hint { font-weight:600; color:${({ theme }) => theme.tournamentDashboard?.hero?.accentStrong || theme.text}; }
  .form-fields label { font-size:.8rem; font-weight:600; display:flex; flex-direction:column; gap:5px; }
  .form-fields input[type='text'] { width:100%; min-height:40px; border:1px solid ${({ theme }) => theme.color2}; color:inherit; border-radius:8px; background:${({ theme }) => theme.bgcards}; padding:8px; font:inherit; }
  .form-fields input[type='range'],.form-fields input[type='checkbox'] { accent-color:#1cb0f6; }
  .form-fields .range span { display:flex; justify-content:space-between; }
  .form-fields .color-field { flex-direction:row; align-items:center; }
  input[type='color'] { width:36px;height:30px;border:0;background:transparent; }
  .error { font-size:.8rem; font-weight:600; background:${({ theme }) => theme.bg3}; padding:10px; border-radius:8px; color:${({ theme }) => theme.text}; }
  .loading { padding:40px; text-align:center; background:${({ theme }) => theme.bgcards}; border-radius:14px; }
  @keyframes sponsor-controls-in { from { opacity:.78; transform:translateY(4px); } to { opacity:1; transform:translateY(0); } }
  @media(max-width:850px) {
    .compose-grid { grid-template-columns:1fr; }
    .preview-panel { position:static; }
    .preview-panel[data-preview-mode='bars'] { position:sticky; top:98px; z-index:5; }
    .preview-content { padding:10px; }
    .preview-toolbar { gap:5px; }
    .preview-toolbar > .segmented:first-child { flex:1 1 auto; }
    .preview-toolbar .theme-options { flex:0 1 auto; }
    .library .panel-heading { align-items:start; }
  }
  @media(max-width:580px) {
    padding-bottom:${({ $hasDrafts }) => $hasDrafts ? 'calc(88px + env(safe-area-inset-bottom, 0px))' : '28px'};
    .heading { align-items:center; }
    .heading .add-label { display:none; }
    .heading p { max-width:24ch; }
    .workspace-navigation { align-items:stretch; flex-direction:column; gap:7px; }
    .workspace-tabs { width:100%; gap:4px; }
    .workspace-tabs button { flex:1 1 0; padding-inline:7px; font-size:.8rem; }
    .save-state { display:none; }
    .save-state.has-drafts { display:flex; position:fixed; inset:auto 0 0; z-index:30; justify-content:space-between; gap:8px; padding:10px 16px calc(10px + env(safe-area-inset-bottom, 0px)); border-top:1px solid ${({ theme }) => theme.color2}; background:${({ theme }) => theme.bgcards}; box-shadow:0 -4px 16px #0001; animation:sponsor-controls-in 180ms cubic-bezier(.23,1,.32,1); }
    .save-state button { min-height:40px; flex:none; }
    .editor-toolbar { flex-direction:column; align-items:stretch; gap:6px; padding:10px; }
    .export-types { flex:0 0 auto; }
    .panel { padding:12px; gap:10px; }
    .preview-panel { position:static; }
    .preview-toolbar { flex-wrap:nowrap; }
    .preview-toolbar .segmented button { padding-inline:7px; font-size:.73rem; }
    .preview-toolbar .theme-options button { font-size:.7rem; }
    .preview-content { padding:8px; gap:8px; }
    .logo-thumbnail { width:52px; height:45px; }
    .sponsor-row { gap:8px; }
    .library-status span { display:none; }
    .row-actions > button:first-child span { display:none; }
    .row-actions > button:first-child { min-width:38px; padding:8px; }
    .form-grid { grid-template-columns:100px minmax(0,1fr); gap:10px; }
    .form-actions { flex-wrap:wrap; }
  }
  @media(max-height:660px) { .preview-panel[data-preview-mode='bars'] { position:static; } }
  @media(prefers-reduced-motion:reduce) { button { transition:none; } .preview-content,.inspector-content,.row-details,.delete-confirm,.save-state { animation:none; } }
`;
