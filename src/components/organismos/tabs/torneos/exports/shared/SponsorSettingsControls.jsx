import React from 'react';
import styled from 'styled-components';
import { normalizeSponsorSettings, SPONSOR_STYLES } from '../../../../../../utils/sponsorSettings';
import { RiCheckLine, RiLayoutTopLine, RiLayoutBottomLine, RiLayoutRowLine, RiEditLine, RiRestartLine } from 'react-icons/ri';

export function SponsorVisibilityControl({ enabled, onChange, disabled, description }) {
  return <VisibilityControl>
    <span><strong>Mostrar patrocinadores</strong>{description && <small>{description}</small>}</span>
    <input type="checkbox" role="switch" aria-label="Mostrar patrocinadores" checked={enabled} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
  </VisibilityControl>;
}

export default function SponsorSettingsControls({ value, onChange, sponsors = [], disabled = false, section = 'all', onEditSponsor, onOrderSponsors }) {
  const settings = normalizeSponsorSettings(value);
  const active = sponsors.filter((sponsor) => sponsor.active !== false);
  const change = (patch) => onChange({ ...settings, ...patch });
  const placements = [
    ...(settings.position !== 'bottom' ? [{ key: 'topIds', label: 'Superior', direction: 'arriba' }] : []),
    ...(settings.position !== 'top' ? [{ key: 'bottomIds', label: 'Inferior', direction: 'abajo' }] : []),
  ];
  const selectedIds = (key) => settings[key] === null ? active.map((sponsor) => sponsor.id) : settings[key];

  const selectSponsor = (key, id, checked) => {
    const selected = selectedIds(key);
    change({ [key]: checked ? [...selected, id] : selected.filter((item) => item !== id) });
  };

  return (
    <Controls>
      {section === 'all' && <SponsorVisibilityControl enabled={settings.enabled} disabled={disabled} onChange={(enabled) => change({ enabled })} />}
      {!settings.enabled && section !== 'all' && <p className="disabled-hint">Activa los patrocinadores para configurar las barras.</p>}
      {settings.enabled && section !== 'appearance' && <>
        {!active.length && <p className="hint">Agrega o activa patrocinadores desde Mi Liga.</p>}
        <fieldset disabled={disabled}><legend>Ubicación de las barras</legend><div className="positions">
          {[['top', 'Arriba', RiLayoutTopLine], ['bottom', 'Abajo', RiLayoutBottomLine], ['both', 'Ambas', RiLayoutRowLine]].map(([position, label, icon]) => <button type="button" key={position} aria-pressed={settings.position === position} onClick={() => change({ position })}>{React.createElement(icon, { 'aria-hidden': true })}{label}</button>)}
        </div></fieldset>
        {active.length > 0 && <fieldset disabled={disabled}>
          <legend>Asignar logos</legend>
          <div className="placement-tools"><span>{active.length} {active.length === 1 ? 'logo disponible' : 'logos disponibles'}</span>{onOrderSponsors && <button type="button" className="text-action" onClick={onOrderSponsors}>Ordenar logos</button>}</div>
          <div className="placement-table">
            <table aria-label="Distribución de patrocinadores">
              <thead>
                <tr>
                  <th scope="col">Patrocinador</th>
                  {placements.map(({ key, label, direction }) => {
                    const total = active.filter((sponsor) => selectedIds(key).includes(sponsor.id)).length;
                    return <th scope="col" key={key}>
                      <span>{label}</span>
                      <label className="bulk-select" title={`Seleccionar todos ${direction}`}>
                        <input type="checkbox" aria-label={`Todos ${direction}`} checked={total === active.length} ref={(input) => { if (input) input.indeterminate = total > 0 && total < active.length; }} onChange={(event) => change({ [key]: event.target.checked ? null : [] })} />
                        <span>{total}/{active.length}</span>
                      </label>
                    </th>;
                  })}
                </tr>
              </thead>
              <tbody>
                {active.map((sponsor) => {
                  const logoScale = settings.logoScales[sponsor.id] ?? (Number(sponsor.display_scale) || 1);
                  const hasCustomSize = Object.hasOwn(settings.logoScales, sponsor.id);
                  return <tr key={sponsor.id}>
                  <th scope="row">
                    {onEditSponsor ? <button type="button" className="placement-brand brand-edit" onClick={() => onEditSponsor(sponsor)} title={`Editar ${sponsor.name}`}>{sponsor.imageSrc && <img src={sponsor.imageSrc} alt="" />}<span>{sponsor.name}</span><RiEditLine aria-hidden="true" /></button> : <span className="placement-brand">{sponsor.imageSrc && <img src={sponsor.imageSrc} alt="" />}<span>{sponsor.name}</span></span>}
                    <div className="row-logo-size">
                      <label className="size-slider"><span>Tamaño <output>{Math.round(logoScale * 100)}%</output></span><input aria-label={`Tamaño del logo de ${sponsor.name}`} type="range" min={0.5} max={1.5} step={0.05} value={logoScale} onChange={(event) => change({ logoScales: { ...settings.logoScales, [sponsor.id]: event.target.valueAsNumber } })} /></label>
                      <button type="button" className="size-reset" disabled={!hasCustomSize || disabled} aria-label={`Restablecer tamaño de ${sponsor.name}`} title="Restablecer tamaño" onClick={() => { const logoScales = { ...settings.logoScales }; delete logoScales[sponsor.id]; change({ logoScales }); }}><RiRestartLine aria-hidden="true" /></button>
                    </div>
                  </th>
                  {placements.map(({ key, direction }) => <td key={key}>
                    <label className="placement-check"><input type="checkbox" aria-label={`Mostrar ${sponsor.name} ${direction}`} checked={selectedIds(key).includes(sponsor.id)} onChange={(event) => selectSponsor(key, sponsor.id, event.target.checked)} /></label>
                  </td>)}
                </tr>;
                })}
              </tbody>
            </table>
          </div>
          <p className="hint placement-hint">{settings.position === 'both' ? 'Puedes incluir un logo en ambas barras.' : 'Elige los logos de esta barra.'} Máximo 12 por barra.</p>
        </fieldset>}
      </>}
      {settings.enabled && section !== 'distribution' && <>
        <fieldset disabled={disabled}><legend>Forma de la barra</legend><div className="bar-options">
          <label><input type="checkbox" checked={settings.edgeToEdge} onChange={(event) => change({ edgeToEdge: event.target.checked })} /> De borde a borde</label>
          <label><input type="checkbox" checked={settings.singleRow} onChange={(event) => change({ singleRow: event.target.checked })} /> Una sola fila horizontal</label>
        </div>{settings.singleRow && active.length > 6 && <p className="hint">Con muchos logos, el tamaño disponible para cada uno disminuye.</p>}</fieldset>
        <fieldset disabled={disabled}><legend>Estilo de barra</legend><div className="styles">{SPONSOR_STYLES.map(({ value: style, label }) => <button type="button" aria-pressed={settings.style === style} key={style} onClick={() => change({ style })}><span className={`sample ${style}`} aria-hidden="true"><i /><i /><i /></span><span>{label}</span>{settings.style === style && <RiCheckLine aria-hidden="true" />}</button>)}</div></fieldset>
        {settings.style === 'hierarchy' && <p className="hint">El primer patrocinador de cada barra tendrá mayor presencia.</p>}
        {settings.style !== 'integrated' && <label className="field">Fondo<select disabled={disabled} value={settings.tone} onChange={(event) => change({ tone: event.target.value })}><option value="auto">Según el diseño</option><option value="light">Claro</option><option value="dark">Oscuro</option><option value="custom">Personalizado</option></select>{settings.tone === 'custom' && <input aria-label="Color de la barra" type="color" value={settings.color} disabled={disabled} onChange={(event) => change({ color: event.target.value })} />}</label>}
        <label className="field">Texto opcional<input type="text" value={settings.label} maxLength={60} disabled={disabled} placeholder="Nuestros patrocinadores" onChange={(event) => change({ label: event.target.value })} /></label>
        <label className="range"><span>Altura de barra <output>{settings.height} px</output></span><input aria-label="Altura de barra" type="range" min={76} max={144} step={4} value={settings.height} disabled={disabled} onChange={(event) => change({ height: event.target.valueAsNumber })} /></label>
        <label className="range"><span>Separación de logos <output>{settings.gap} px</output></span><input aria-label="Separación de logos" type="range" min={8} max={36} step={2} value={settings.gap} disabled={disabled} onChange={(event) => change({ gap: event.target.valueAsNumber })} /></label>
      </>}
    </Controls>
  );
}

const Controls = styled.div`
  display:flex; flex-direction:column; gap:12px; min-width:0; color:${({ theme }) => theme.text}; font-size:.84rem;
  input[type='checkbox'] { accent-color:#1cb0f6; width:18px; height:18px; flex:none; cursor:pointer; }
  .disabled-hint { margin:0; padding:16px; font-size:.82rem; color:${({ theme }) => theme.colorSubtitle}; text-align:center; border:1px dashed ${({ theme }) => theme.color2}; border-radius:10px; }
  fieldset { border:0; padding:0; margin:0; min-width:0; } legend { font-weight:700; padding:0; margin:0 0 7px; } .positions { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; } .styles { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; } button { min-height:40px; font:inherit; font-weight:600; border:1px solid ${({ theme }) => theme.color2}; background:${({ theme }) => theme.bg3}; color:inherit; border-radius:9px; padding:6px 9px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; } button[aria-pressed='true'] { background:${({ theme }) => theme.bg6}; border-color:#1cb0f6; } button:active:not(:disabled) { transform:scale(.98); } .positions svg { font-size:1rem; } .styles button { flex-wrap:wrap; justify-content:flex-start; font-size:.76rem; } .styles button > span:nth-child(2) { flex:1; text-align:left; } .sample { display:flex; align-items:center; justify-content:center; width:38px; height:17px; padding:2px; gap:3px; border-radius:3px; background:${({ theme }) => theme.bgtotal}; flex:none; } .sample i { width:7px; height:6px; background:${({ theme }) => theme.colorSubtitle}; border-radius:1px; } .sample.strip { background:#1d3448; } .sample.strip i { background:#fff; } .sample.tiles i { border:1px solid #6f879a; background:#e9f1f8; height:11px; } .sample.hierarchy i:first-child { width:12px; height:10px; }
  .placement-tools { display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:.75rem; color:${({ theme }) => theme.colorSubtitle}; margin-bottom:6px; }
  .placement-tools .text-action { background:transparent; border:0; padding:4px 0; min-height:30px; color:${({ theme }) => theme.tournamentDashboard?.hero?.accentStrong || theme.primary}; font-size:.75rem; text-decoration:underline; text-underline-offset:3px; }
  .bar-options { display:flex; flex-direction:column; gap:8px; }
  .bar-options label { display:flex; align-items:center; gap:8px; min-height:36px; cursor:pointer; }
  .placement-table { max-height: min(360px, 46dvh); overflow:auto; overscroll-behavior:contain; border:1px solid ${({ theme }) => theme.color2}; border-radius:9px; background:${({ theme }) => theme.bgcards}; }
  .placement-table table { width:100%; border-collapse:separate; border-spacing:0; table-layout:fixed; font-size:.78rem; }
  .placement-table thead th { position:sticky; top:0; z-index:1; background:${({ theme }) => theme.bg3}; border-bottom:1px solid ${({ theme }) => theme.color2}; text-align:center; padding:7px 4px; font-size:.73rem; }
  .placement-table thead th:first-child { text-align:left; padding-left:10px; }
  .placement-table th:not(:first-child) { width:70px; }
  .placement-table tbody th { font-weight:600; text-align:left; padding:6px 10px; }
  .placement-table tbody td { text-align:center; padding:2px 4px; vertical-align:middle; }
  .placement-table tbody tr:not(:last-child) > * { border-bottom:1px solid ${({ theme }) => theme.color2}; }
  .placement-brand { display:flex; align-items:center; gap:8px; min-height:32px; overflow-wrap:anywhere; }
  .placement-brand span { flex:1; min-width:0; text-align:left; overflow-wrap:anywhere; }
  button.brand-edit { width:100%; background:transparent; border:0; padding:0; min-height:38px; justify-content:flex-start; font-size:inherit; color:inherit; }
  button.brand-edit svg { color:${({ theme }) => theme.colorSubtitle}; flex:none; font-size:.92rem; opacity:.7; }
  @media(hover:hover) { button.brand-edit:hover svg { opacity:1; color:${({ theme }) => theme.primary}; } }
  .placement-brand img { width:30px; height:24px; flex:none; object-fit:contain; border-radius:3px; background:#e8edf0; padding:2px; }
  .row-logo-size { display:flex; align-items:center; gap:5px; margin-top:3px; min-width:0; }
  .size-slider { display:flex; flex:1; min-width:0; flex-direction:column; gap:0; font-weight:500; }
  .size-slider span { display:flex; justify-content:space-between; gap:4px; font-size:.68rem; color:${({ theme }) => theme.colorSubtitle}; }
  .size-slider output { font-size:.7rem; font-variant-numeric:tabular-nums; }
  .size-slider input { margin:0; min-width:0; height:24px; }
  button.size-reset { min-height:30px; width:30px; flex:none; padding:4px; background:transparent; border:0; font-size:.9rem; }
  button.size-reset:disabled { opacity:.35; }
  @media(max-width:420px) { .placement-table th:not(:first-child) { width:59px; } .placement-table tbody th { padding:6px; } .row-logo-size { gap:2px; } button.size-reset { width:26px; } }
  .placement-check { display:grid; place-items:center; min-height:40px; min-width:40px; cursor:pointer; border-radius:7px; transition:background 160ms cubic-bezier(.23,1,.32,1); }
  .placement-check:has(input:checked) { background:${({ theme }) => theme.bg6}; }
  .placement-table tbody tr:hover { background:${({ theme }) => theme.bg3}; }
  .bulk-select { display:flex; justify-content:center; align-items:center; gap:4px; font-size:.68rem; color:${({ theme }) => theme.colorSubtitle}; }
  .placement-hint { margin-top:6px !important; }
  .field,.range { display:flex; flex-direction:column; gap:5px; font-weight:600; } .range span { display:flex; justify-content:space-between; } output { font-size:.78rem; color:${({ theme }) => theme.colorSubtitle}; } input[type='range'] { width:100%; accent-color:#1cb0f6; } input[type='text'],select { width:100%; min-height:38px; box-sizing:border-box; border:1px solid ${({ theme }) => theme.color2}; border-radius:8px; padding:6px 10px; color:inherit; background:${({ theme }) => theme.bgtotal}; font:inherit; } input[type='color'] { width:42px; height:34px; border:1px solid ${({ theme }) => theme.color2}; border-radius:8px;background:transparent; } .hint { margin:0; color:${({ theme }) => theme.colorSubtitle}; font-size:.78rem; }
  :is(button,input,select,summary):focus-visible { outline:2px solid #1cb0f6; outline-offset:2px; } :disabled { cursor:not-allowed; opacity:.55; }
  @media(prefers-reduced-motion:reduce) { .placement-check { transition:none; } }
`;

const VisibilityControl = styled.label`
  display:flex; align-items:center; flex-shrink:0; gap:10px; justify-content:space-between; min-height:40px; cursor:pointer;
  strong { display:block; font-weight:650; font-size:.84rem; }
  small { display:block; color:${({ theme }) => theme.colorSubtitle}; margin-top:3px; font-size:.76rem; }
  input[role='switch'] { appearance:none; width:40px; height:24px; flex:none; border:1px solid ${({ theme }) => theme.color2}; background:${({ theme }) => theme.bg4}; border-radius:20px; padding:3px; cursor:pointer; transition:background 170ms ease, border-color 170ms ease; }
  input[role='switch']::before { content:''; display:block; width:16px; height:16px; border-radius:50%; background:#fff; transition:transform 170ms cubic-bezier(.23,1,.32,1); }
  input[role='switch']:checked { background:#1cb0f6; border-color:#1cb0f6; }
  input[role='switch']:checked::before { transform:translateX(16px); }
  input:focus-visible { outline:2px solid #1cb0f6; outline-offset:2px; }
  input:disabled { opacity:.5; cursor:not-allowed; }
  @media(prefers-reduced-motion:reduce) { input,input::before { transition:none; } }
`;
