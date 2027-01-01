import { useMemo, useRef, useState } from "react";
import {
  RiAddLine,
  RiArrowRightLine,
  RiCheckLine,
  RiFileImageLine,
  RiRestartLine,
  RiSubtractLine,
} from "react-icons/ri";
import styled from "styled-components";
import { DynamicTeamLogo } from "../organismos/equipos/DynamicTeamLogo";
import {
  MatchdayCedulaIcon,
  PostMatchPublishIcon,
  ScoreboardMatchIcon,
  SponsorRibbonIcon,
} from "./LandingIcons.jsx";

const DEMO_TEAMS = [
  { id: "norte", name: "Equipo Demo Norte", short: "Norte", color: "#1485e7", delegate: "Delegado de ejemplo" },
  { id: "sur", name: "Equipo Demo Sur", short: "Sur", color: "#ec583b", delegate: "Delegada de ejemplo" },
];

const BASE_STANDINGS = [
  { id: "centro", name: "Real Centro", color: "#e7424e", pj: 12, diff: 11, pts: 28 },
  { id: "norte", name: "Equipo Demo Norte", color: "#1485e7", pj: 11, diff: 9, pts: 26 },
  { id: "sur", name: "Equipo Demo Sur", color: "#ec583b", pj: 11, diff: 8, pts: 26 },
  { id: "union", name: "Club Unión", color: "#189b76", pj: 12, diff: 4, pts: 25 },
];

const INITIAL_SCORE = [2, 1];

const STAGES = [
  { id: "escanear", label: "01 · Escanea cédula", Icon: MatchdayCedulaIcon },
  { id: "confirmar", label: "02 · Confirma resultado", Icon: ScoreboardMatchIcon },
  { id: "publicar", label: "03 · Publica jornada", Icon: PostMatchPublishIcon },
];

const BRAND_COLORS = [
  { id: "blue", label: "Azul", hex: "#0678cd" },
  { id: "emerald", label: "Esmeralda", hex: "#047857" },
  { id: "crimson", label: "Carmesí", hex: "#c81e1e" },
  { id: "amber", label: "Ámbar", hex: "#b45309" },
];

const DEMO_SPONSORS = [
  "Deportes Central",
  "Canchas del Valle",
  "Hidratación Sur",
];

const SCANNED_EVENTS = [
  { label: "Marcador detectado", value: "2 – 1" },
  { label: "Goleadores Norte", value: "M. Gómez (#10), A. Silva (#7)" },
  { label: "Goleador Sur", value: "R. Torres (#9)" },
  { label: "Tarjeta amarilla", value: "L. Pérez (#4) · Norte" },
  { label: "Árbitro", value: "Árbitro de ejemplo" },
];

function computeOutcome(home, away, shootoutWinner) {
  if (home > away) {
    return {
      points: [3, 0],
      text: "Norte gana y suma 3 puntos.",
    };
  }
  if (away > home) {
    return {
      points: [0, 3],
      text: "Sur gana y suma 3 puntos.",
    };
  }
  if (shootoutWinner === "norte") {
    return {
      points: [2, 1],
      text: "Empate con punto extra en penales para Norte (2 pts) y 1 pt para Sur.",
    };
  }
  if (shootoutWinner === "sur") {
    return {
      points: [1, 2],
      text: "Empate con punto extra en penales para Sur (2 pts) y 1 pt para Norte.",
    };
  }
  return {
    points: [1, 1],
    text: "Empate. Cada equipo suma 1 punto.",
  };
}

export default function MatchdayDemoSection() {
  const [stage, setStage] = useState(0);
  const [isScanned, setIsScanned] = useState(false);
  const [score, setScore] = useState(INITIAL_SCORE);
  const [shootoutWinner, setShootoutWinner] = useState("none");
  const [exportFormat, setExportFormat] = useState("post");
  const [brandColor, setBrandColor] = useState(BRAND_COLORS[0].hex);
  const [showSponsors, setShowSponsors] = useState(true);
  const tabRefs = useRef([]);

  const [home, away] = score;
  const isTie = home === away;
  const { points, text: outcomeText } = computeOutcome(home, away, shootoutWinner);

  const standings = useMemo(() => {
    const goalDiff = [home - away, away - home];
    return BASE_STANDINGS.map((team) => {
      if (team.id === "norte") {
        return { ...team, pj: team.pj + 1, diff: team.diff + goalDiff[0], pts: team.pts + points[0], updated: true };
      }
      if (team.id === "sur") {
        return { ...team, pj: team.pj + 1, diff: team.diff + goalDiff[1], pts: team.pts + points[1], updated: true };
      }
      return { ...team, updated: false };
    }).sort((a, b) => b.pts - a.pts || b.diff - a.diff || a.name.localeCompare(b.name));
  }, [away, home, points]);

  function selectStage(next) {
    setStage(next);
  }

  function handleTabKeyDown(event, index) {
    const next = {
      ArrowRight: (index + 1) % STAGES.length,
      ArrowLeft: (index + STAGES.length - 1) % STAGES.length,
      Home: 0,
      End: STAGES.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setStage(next);
    tabRefs.current[next]?.focus();
  }

  function changeGoals(index, delta) {
    setScore((current) => {
      const next = current.map((value, i) => (i === index ? value + delta : value));
      if (next[0] !== next[1]) setShootoutWinner("none");
      return next;
    });
  }

  function resetScore() {
    setScore(INITIAL_SCORE);
    setShootoutWinner("none");
  }

  function applyScanAndContinue() {
    setIsScanned(true);
    setScore(INITIAL_SCORE);
    setShootoutWinner("none");
    setStage(1);
  }

  return (
    <Section id="preview" aria-labelledby="demo-heading">
      <div className="lp-container">
        <Header>
          <div>
            <h2 className="lp-h2" id="demo-heading">Simula el cierre de una jornada</h2>
            <p className="lp-lead">
              Recorre el flujo real en tu navegador: lee una cédula, ajusta el marcador o penales y prepara la tabla para publicar.
            </p>
          </div>
          <small className="demo-note">Ejemplo ilustrativo · Datos ficticios</small>
        </Header>

        <StageTabs role="tablist" aria-label="Etapas del cierre de jornada" style={{ "--stage": stage }}>
          {STAGES.map((item, index) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              className="lp-icon-host"
              ref={(element) => { tabRefs.current[index] = element; }}
              id={`demo-tab-${item.id}`}
              aria-selected={stage === index}
              aria-controls={`demo-panel-${item.id}`}
              tabIndex={stage === index ? 0 : -1}
              onClick={() => selectStage(index)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <item.Icon size={20} />
              <span>{item.label}</span>
            </button>
          ))}
        </StageTabs>

        {/* Stage 1: Escanea una cédula */}
        <Panel
          id="demo-panel-escanear"
          role="tabpanel"
          aria-labelledby="demo-tab-escanear"
          tabIndex={0}
          hidden={stage !== 0}
        >
          <SheetCard>
            <div className="sheet-top">
              <div>
                <strong>Cédula arbitral · Jornada 12</strong>
                <span>Fútbol 7 · Categoría Libre</span>
              </div>
              <span className="sheet-badge">
                <RiFileImageLine aria-hidden="true" /> Foto adjunta
              </span>
            </div>
            <div className="sheet-teams">
              <div className="sheet-team">
                <span aria-hidden="true"><DynamicTeamLogo name={DEMO_TEAMS[0].name} color={DEMO_TEAMS[0].color} size={36} /></span>
                <div>
                  <strong>{DEMO_TEAMS[0].name}</strong>
                  <small>{DEMO_TEAMS[0].delegate}</small>
                </div>
                <span className="sheet-score">2</span>
              </div>
              <div className="sheet-team">
                <span aria-hidden="true"><DynamicTeamLogo name={DEMO_TEAMS[1].name} color={DEMO_TEAMS[1].color} size={36} /></span>
                <div>
                  <strong>{DEMO_TEAMS[1].name}</strong>
                  <small>{DEMO_TEAMS[1].delegate}</small>
                </div>
                <span className="sheet-score">1</span>
              </div>
            </div>
            <div className="sheet-raw">
              <p><span>Anotaciones:</span> M. Gómez #10 (2-0), A. Silva #7, R. Torres #9</p>
              <p><span>Amonestados:</span> L. Pérez #4 (Norte) · <span>Árbitro:</span> Árbitro de ejemplo</p>
            </div>
          </SheetCard>

          <ScanResultCard>
            <div className="scan-head">
              <div>
                <h3>{isScanned ? "Lectura lista para revisión" : "Asistente de captura"}</h3>
                <p>
                  {isScanned
                    ? "Datos detectados y vinculados al plantel de ejemplo. Puedes revisarlos antes de guardar."
                    : "Pulsa el botón para simular la extracción de marcador, goleadores y tarjetas sin usar IA externa."}
                </p>
              </div>
            </div>

            {isScanned ? (
              <>
                <dl className="scan-list">
                  {SCANNED_EVENTS.map((row) => (
                    <div key={row.label}>
                      <dt>{row.label}</dt>
                      <dd>{row.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="archive-status">
                  <RiCheckLine aria-hidden="true" />
                  Foto de cédula archivada en el partido
                </p>
                <div className="scan-actions">
                  <button type="button" className="lp-btn lp-btn-primary" onClick={applyScanAndContinue}>
                    Confirmar resultado
                    <RiArrowRightLine aria-hidden="true" />
                  </button>
                  <button type="button" className="lp-btn lp-btn-ghost" onClick={() => setIsScanned(false)}>
                    <RiRestartLine aria-hidden="true" />
                    Volver a escanear
                  </button>
                </div>
              </>
            ) : (
              <div className="scan-empty">
                <p>La revisión siempre es humana: ningún dato se publica sin tu confirmación.</p>
                <div className="scan-actions">
                  <button type="button" className="lp-btn lp-btn-primary lp-icon-host" onClick={() => setIsScanned(true)}>
                    <MatchdayCedulaIcon size={22} accentColor="currentColor" tintColor="transparent" />
                    Simular lectura de cédula
                  </button>
                  <button type="button" className="lp-btn lp-btn-ghost" onClick={() => setStage(1)}>
                    Saltar a marcador
                  </button>
                </div>
              </div>
            )}
          </ScanResultCard>
        </Panel>

        {/* Stage 2: Confirma el resultado */}
        <Panel
          id="demo-panel-confirmar"
          role="tabpanel"
          aria-labelledby="demo-tab-confirmar"
          tabIndex={0}
          hidden={stage !== 1}
        >
          <MatchCard>
            <header>
              <h3>Jornada 12</h3>
              <button type="button" onClick={resetScore}>
                <RiRestartLine aria-hidden="true" /> Reiniciar
              </button>
            </header>
            {DEMO_TEAMS.map(({ id, name, color, delegate }, index) => (
              <TeamRow key={id} role="group" aria-label={name}>
                <span aria-hidden="true"><DynamicTeamLogo name={name} color={color} size={42} /></span>
                <div className="team-copy">
                  <strong>{name}</strong>
                  <span>{delegate}</span>
                </div>
                <Counter>
                  <button
                    type="button"
                    aria-label={`Quitar gol a ${name}`}
                    disabled={score[index] === 0}
                    onClick={() => changeGoals(index, -1)}
                  >
                    <RiSubtractLine aria-hidden="true" />
                  </button>
                  <strong>{score[index]}</strong>
                  <button
                    type="button"
                    aria-label={`Sumar gol a ${name}`}
                    disabled={score[index] === 99}
                    onClick={() => changeGoals(index, 1)}
                  >
                    <RiAddLine aria-hidden="true" />
                  </button>
                </Counter>
                <Points>{points[index]} {points[index] === 1 ? "pt" : "pts"}</Points>
              </TeamRow>
            ))}

            {isTie && (
              <ShootoutBox role="group" aria-label="Punto extra en penales">
                <span>Punto extra en penales</span>
                <div className="shootout-buttons">
                  {[
                    { id: "none", label: "Sin penales" },
                    { id: "norte", label: "Punto extra Norte" },
                    { id: "sur", label: "Punto extra Sur" },
                  ].map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={shootoutWinner === option.id}
                      onClick={() => setShootoutWinner(option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </ShootoutBox>
            )}

            <output aria-live="polite" aria-atomic="true">
              <strong>{home} – {away}</strong>
              <span>{outcomeText}</span>
            </output>
          </MatchCard>

          <MiniStandingsCard>
            <div className="standings-head">
              <h3>Clasificación recalculada</h3>
              <span>Top 4 · Ejemplo</span>
            </div>
            <MiniTable aria-label="Mini tabla de posiciones recalculada">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Equipo</th>
                  <th scope="col">PJ</th>
                  <th scope="col">DIF</th>
                  <th scope="col">PTS</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((team, idx) => (
                  <tr key={team.id} data-updated={team.updated ? "true" : undefined}>
                    <td>{idx + 1}</td>
                    <th scope="row">
                      <span>
                        <span aria-hidden="true"><DynamicTeamLogo name={team.name} color={team.color} size={24} /></span>
                        {team.name}
                      </span>
                    </th>
                    <td>{team.pj}</td>
                    <td>{team.diff > 0 ? `+${team.diff}` : team.diff}</td>
                    <td className="pts">{team.pts}</td>
                  </tr>
                ))}
              </tbody>
            </MiniTable>
            <div className="standings-footer">
              <button type="button" className="lp-btn lp-btn-primary" onClick={() => setStage(2)}>
                Ver publicación de la jornada
                <RiArrowRightLine aria-hidden="true" />
              </button>
            </div>
          </MiniStandingsCard>
        </Panel>

        {/* Stage 3: Publica la jornada */}
        <Panel
          id="demo-panel-publicar"
          role="tabpanel"
          aria-labelledby="demo-tab-publicar"
          tabIndex={0}
          hidden={stage !== 2}
        >
          <PublishControls>
            <h3>Personaliza la imagen de tu liga</h3>
            <p>
              Ajusta el formato, el color de tu liga y la barra de patrocinadores. La vista previa refleja el marcador ({home} – {away}) que confirmaste.
            </p>

            <div className="control-block">
              <span className="control-label">Formato</span>
              <div className="segmented" role="group" aria-label="Formato de publicación">
                <button
                  type="button"
                  aria-pressed={exportFormat === "post"}
                  onClick={() => setExportFormat("post")}
                >
                  Post
                </button>
                <button
                  type="button"
                  aria-pressed={exportFormat === "story"}
                  onClick={() => setExportFormat("story")}
                >
                  Historia
                </button>
              </div>
            </div>

            <div className="control-block">
              <span className="control-label">Color de la liga</span>
              <div className="swatches" role="group" aria-label="Color de la liga">
                {BRAND_COLORS.map((swatch) => (
                  <button
                    key={swatch.id}
                    type="button"
                    aria-label={swatch.label}
                    aria-pressed={brandColor === swatch.hex}
                    onClick={() => setBrandColor(swatch.hex)}
                  >
                    <span className="dot" style={{ background: swatch.hex }} aria-hidden="true" />
                    {swatch.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="control-block">
              <button
                type="button"
                className="sponsor-switch lp-icon-host"
                aria-pressed={showSponsors}
                onClick={() => setShowSponsors((current) => !current)}
              >
                <SponsorRibbonIcon size={20} />
                {showSponsors ? "Ocultar barra de patrocinadores" : "Mostrar barra de patrocinadores"}
              </button>
            </div>

            <small className="sim-disclaimer">
              Ejemplo ilustrativo · Datos ficticios · Simulación local sin cuenta
            </small>
          </PublishControls>

          <ExportStage>
            <ExportCard $story={exportFormat === "story"} $brandColor={brandColor}>
              <div className="export-header">
                <strong>Liga Demo Municipal</strong>
                <span>Jornada 12 · {exportFormat === "story" ? "Historia 9:16" : "Post 4:5"}</span>
              </div>
              <div className="export-score">
                <span>Norte</span>
                <strong>{home} – {away}</strong>
                <span>Sur</span>
              </div>
              <table className="export-table" aria-label="Vista previa de tabla exportable">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Equipo</th>
                    <th scope="col">DIF</th>
                    <th scope="col">PTS</th>
                  </tr>
                </thead>
                <tbody>
                  {standings.map((team, idx) => (
                    <tr key={team.id}>
                      <td>{idx + 1}</td>
                      <th scope="row">{team.name}</th>
                      <td>{team.diff > 0 ? `+${team.diff}` : team.diff}</td>
                      <td>{team.pts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {showSponsors && (
                <div className="export-sponsors" aria-label="Barra de patrocinadores de ejemplo">
                  <small>Patrocinan</small>
                  <div>
                    {DEMO_SPONSORS.map((sponsor) => (
                      <span key={sponsor}>{sponsor}</span>
                    ))}
                  </div>
                </div>
              )}
            </ExportCard>
          </ExportStage>
        </Panel>
      </div>
    </Section>
  );
}

const Section = styled.section`
  background: var(--lp-bg);
  padding-block: var(--lp-section-space);
`;

const Header = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 20px;
  flex-wrap: wrap;

  .demo-note {
    font-size: 13px;
    font-weight: 500;
    color: var(--lp-text-muted);
    white-space: nowrap;
  }
`;

const StageTabs = styled.div`
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  padding: 5px;
  margin-top: clamp(24px, 3vw, 36px);
  border-radius: 14px;
  background: var(--lp-surface);
  border: 1px solid var(--lp-border);

  &::before {
    content: "";
    position: absolute;
    inset-block: 5px;
    left: 5px;
    width: calc((100% - 10px) / 3);
    border-radius: 10px;
    background: var(--lp-tint);
    transform: translateX(calc(var(--stage) * 100%));
    transition: transform 190ms var(--lp-ease);
    pointer-events: none;
  }

  button {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 48px;
    padding: 10px 12px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--lp-text-muted);
    font-size: clamp(12px, 1.15vw, 15px);
    font-weight: 600;
    line-height: 1.3;
    transition: color 150ms ease, transform 140ms var(--lp-ease);
  }
  button svg { flex: none; }

  button[aria-selected="true"] {
    color: var(--lp-accent);
  }

  @media (hover: hover) and (pointer: fine) {
    button[aria-selected="false"]:hover {
      color: var(--lp-accent);
    }
  }

  @media (max-width: 640px) {
    button {
      flex-direction: column;
      gap: 4px;
      padding: 8px 6px;
      font-size: 12px;
      text-wrap: balance;
    }
  }
`;

const Panel = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  gap: clamp(18px, 3vw, 32px);
  align-items: start;
  margin-top: 20px;

  &[hidden] { display: none; }
  &:not([hidden]) {
    @media (prefers-reduced-motion: no-preference) {
      animation: lp-tab-in 180ms var(--lp-ease) both;
    }
  }
  &:focus-visible { outline-offset: 6px; border-radius: 16px; }

  @media (max-width: 880px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const SheetCard = styled.div`
  border: 1px solid var(--lp-border);
  border-radius: 18px;
  background: var(--lp-surface);
  padding: clamp(18px, 2.4vw, 26px);
  box-shadow: var(--lp-shadow);
  font-variant-numeric: tabular-nums;

  .sheet-top {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
    padding-bottom: 16px;
    border-bottom: 1px dashed var(--lp-border);
  }

  .sheet-top strong { display: block; font-size: 16px; font-weight: 700; }
  .sheet-top span { font-size: 13px; color: var(--lp-text-muted); }

  .sheet-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--lp-tint);
    color: var(--lp-accent);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }

  .sheet-teams {
    display: grid;
    gap: 12px;
    padding-block: 18px;
  }

  .sheet-team {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--lp-bg);
    border: 1px solid var(--lp-border);
  }

  .sheet-team > span svg { filter: none !important; }
  .sheet-team div { min-width: 0; }
  .sheet-team strong { display: block; font-size: 15px; line-height: 1.3; }
  .sheet-team small { display: block; color: var(--lp-text-muted); font-size: 12px; }
  .sheet-score {
    margin-left: auto;
    font-size: 24px;
    font-weight: 700;
    color: var(--lp-accent);
    min-width: 28px;
    text-align: center;
  }

  .sheet-raw {
    padding-top: 14px;
    border-top: 1px dashed var(--lp-border);
    font-size: 13px;
    color: var(--lp-text-muted);
    display: grid;
    gap: 6px;
  }
  .sheet-raw p { margin: 0; }
  .sheet-raw span { font-weight: 600; color: var(--lp-text); }
`;

const ScanResultCard = styled.div`
  border: 1px solid var(--lp-border);
  border-radius: 18px;
  background: var(--lp-surface);
  padding: clamp(18px, 2.4vw, 26px);
  display: grid;
  gap: 16px;

  h3 { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.02em; }
  p { margin: 6px 0 0; font-size: 14px; color: var(--lp-text-muted); line-height: 1.6; }

  .scan-list {
    margin: 0;
    border-top: 1px solid var(--lp-border);
    @media (prefers-reduced-motion: no-preference) {
      animation: lp-pop-in 170ms var(--lp-ease) both;
    }
  }

  .scan-list > div {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    padding: 11px 0;
    border-bottom: 1px solid var(--lp-border);
    font-size: 14px;
  }

  .scan-list dt { color: var(--lp-text-muted); }
  .scan-list dd { margin: 0; font-weight: 600; text-align: right; color: var(--lp-text); }

  .archive-status {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: #116541;
  }

  .landing-scope[data-theme="dark"] & .archive-status {
    color: #84e4b2;
  }

  .scan-empty {
    display: grid;
    gap: 16px;
    padding: 16px;
    border-radius: 12px;
    background: var(--lp-bg);
    border: 1px solid var(--lp-border);
  }
  .scan-empty p { margin: 0; }

  .scan-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  @media (max-width: 480px) {
    .scan-list > div { flex-direction: column; gap: 2px; }
    .scan-list dd { text-align: left; }
    .scan-actions .lp-btn { width: 100%; }
  }
`;

const MatchCard = styled.div`
  border: 1px solid var(--lp-border);
  border-radius: 18px;
  background: var(--lp-surface);
  box-shadow: var(--lp-shadow);
  font-variant-numeric: tabular-nums;

  header, output {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px clamp(14px, 2vw, 24px);
  }
  header { justify-content: space-between; }
  h3 { font-size: 18px; font-weight: 600; margin: 0; }
  header button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    font-weight: 600;
    color: var(--lp-accent);
    background: none;
    border: 0;
    min-height: 44px;
  }
  output {
    background: var(--lp-tint);
    border-radius: 0 0 17px 17px;
    font-size: 14px;
    min-height: 68px;
    strong { white-space: nowrap; color: var(--lp-accent); font-size: 20px; }
  }
`;

const TeamRow = styled.div`
  display: flex;
  gap: 12px;
  align-items: center;
  border-top: 1px solid var(--lp-border);
  padding: 18px clamp(14px, 2vw, 24px);
  > span { display: flex; }
  > span svg { filter: none !important; }
  .team-copy { min-width: 0; }
  .team-copy span { display: block; color: var(--lp-text-muted); font-size: 13px; }

  @media (max-width: 545px), (min-width: 881px) and (max-width: 1080px) {
    display: grid;
    grid-template-columns: 42px 1fr auto;
    padding-block: 14px;
    font-size: 15px;
    .team-copy { grid-column: 2 / -1; }
  }
`;

const Counter = styled.div`
  margin-left: auto;
  display: flex;
  align-items: center;
  grid-column: 1 / 3;
  button {
    display: grid;
    place-items: center;
    border-radius: 12px;
    width: 44px;
    height: 44px;
    font-size: 20px;
    background: var(--lp-bg);
    color: var(--lp-accent);
    border: 1px solid var(--lp-border);
  }
  button:disabled { opacity: 0.45; cursor: default; }
  strong { width: 48px; text-align: center; font-size: 25px; }
  @media (hover: hover) and (pointer: fine) {
    button:enabled:hover { background: var(--lp-tint); }
  }
  @media (max-width: 545px), (min-width: 881px) and (max-width: 1080px) { margin-left: 0; }
`;

const Points = styled.strong`
  width: 48px;
  text-align: right;
  font-size: 15px;
  white-space: nowrap;
  color: var(--lp-accent);
`;

const ShootoutBox = styled.div`
  display: grid;
  gap: 10px;
  padding: 14px clamp(14px, 2vw, 24px);
  border-top: 1px solid var(--lp-border);
  background: var(--lp-bg);

  @media (prefers-reduced-motion: no-preference) {
    animation: lp-pop-in 160ms var(--lp-ease) both;
  }

  > span {
    font-size: 13px;
    font-weight: 600;
    color: var(--lp-text);
  }

  .shootout-buttons {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  button {
    min-height: 40px;
    padding: 6px 8px;
    border: 1px solid var(--lp-border);
    border-radius: 10px;
    background: var(--lp-surface);
    color: var(--lp-text-muted);
    font-size: 12px;
    font-weight: 600;
  }

  button[aria-pressed="true"] {
    background: var(--lp-tint);
    border-color: var(--lp-accent);
    color: var(--lp-accent);
  }

  @media (max-width: 460px) {
    .shootout-buttons { grid-template-columns: minmax(0, 1fr); }
  }
`;

const MiniStandingsCard = styled.div`
  border: 1px solid var(--lp-border);
  border-radius: 18px;
  background: var(--lp-surface);
  overflow: clip;
  display: grid;

  .standings-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10px;
    padding: 16px clamp(14px, 2vw, 22px);
  }
  .standings-head h3 { margin: 0; font-size: 17px; font-weight: 600; }
  .standings-head span { font-size: 12px; color: var(--lp-text-muted); white-space: nowrap; }

  .standings-footer {
    padding: 14px clamp(14px, 2vw, 22px);
    border-top: 1px solid var(--lp-border);
    display: flex;
    justify-content: flex-end;
  }
  @media (max-width: 480px) {
    .standings-footer .lp-btn { width: 100%; }
  }
`;

const MiniTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
  font-size: 13px;

  th, td { padding: 10px 8px; text-align: center; white-space: nowrap; }
  thead th {
    background: var(--lp-bg);
    color: var(--lp-text-muted);
    font-weight: 600;
    font-size: 12px;
  }
  tbody tr { border-top: 1px solid var(--lp-border); }
  tbody tr[data-updated="true"] { background: var(--lp-tint); }
  th:nth-child(2), td:nth-child(2) { text-align: left; }
  tbody th span { display: inline-flex; align-items: center; gap: 8px; font-weight: 600; }
  tbody th svg { filter: none !important; }
  .pts { font-weight: 700; color: var(--lp-accent); }
`;

const PublishControls = styled.div`
  border: 1px solid var(--lp-border);
  border-radius: 18px;
  background: var(--lp-surface);
  padding: clamp(18px, 2.4vw, 26px);
  display: grid;
  gap: 18px;

  h3 { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.02em; }
  p { margin: 0; font-size: 14px; color: var(--lp-text-muted); line-height: 1.6; }

  .control-block { display: grid; gap: 8px; }
  .control-label { font-size: 13px; font-weight: 600; color: var(--lp-text); }

  .segmented {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
    padding: 4px;
    border-radius: 12px;
    background: var(--lp-bg);
    border: 1px solid var(--lp-border);
  }

  .segmented button {
    min-height: 42px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--lp-text-muted);
    font-size: 14px;
    font-weight: 600;
  }
  .segmented button[aria-pressed="true"] {
    background: var(--lp-surface);
    color: var(--lp-accent);
    box-shadow: 0 1px 4px rgb(12 36 62 / 10%);
  }

  .swatches {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .swatches button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 42px;
    padding: 6px 12px;
    border-radius: 10px;
    border: 1px solid var(--lp-border);
    background: var(--lp-bg);
    font-size: 13px;
    font-weight: 600;
    color: var(--lp-text);
  }
  .swatches button[aria-pressed="true"] {
    border-color: var(--lp-accent);
    background: var(--lp-tint);
    color: var(--lp-accent);
  }
  .dot { width: 14px; height: 14px; border-radius: 50%; flex: none; }

  .sponsor-switch {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    padding: 10px 14px;
    border-radius: 10px;
    border: 1px solid var(--lp-border);
    background: var(--lp-bg);
    color: var(--lp-text);
    font-size: 14px;
    font-weight: 600;
  }
  .sponsor-switch[aria-pressed="true"] {
    background: var(--lp-tint);
    border-color: var(--lp-accent);
    color: var(--lp-accent);
  }

  .sim-disclaimer {
    font-size: 12px;
    color: var(--lp-text-muted);
  }
`;

const ExportStage = styled.div`
  display: grid;
  place-items: center;
  padding: clamp(16px, 2.5vw, 28px);
  border-radius: 18px;
  border: 1px dashed var(--lp-border);
  background: var(--lp-surface);
`;

const ExportCard = styled.figure`
  margin: 0;
  width: ${({ $story }) => ($story ? "min(100%, 300px)" : "min(100%, 460px)")};
  min-height: ${({ $story }) => ($story ? "420px" : "auto")};
  border-radius: 16px;
  overflow: clip;
  border: 1px solid var(--lp-border);
  background: var(--lp-surface);
  box-shadow: var(--lp-shadow);
  display: flex;
  flex-direction: column;
  font-variant-numeric: tabular-nums;
  transition: width 200ms var(--lp-ease);

  .export-header {
    padding: 16px 18px;
    color: #fff;
    background: ${({ $brandColor }) => $brandColor};
    display: flex;
    flex-direction: column;
    gap: 2px;
    transition: background-color 180ms ease;
  }
  .export-header strong { font-size: 17px; font-weight: 700; letter-spacing: -0.02em; }
  .export-header span { font-size: 12px; opacity: 0.92; }

  .export-score {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 10px;
    padding: 14px 18px;
    background: var(--lp-bg);
    border-bottom: 1px solid var(--lp-border);
    font-size: 13px;
    font-weight: 600;
  }
  .export-score span:last-child { text-align: right; }
  .export-score strong {
    font-size: 20px;
    font-weight: 700;
    color: var(--lp-text);
    white-space: nowrap;
  }

  .export-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    flex: 1;
  }
  .export-table th, .export-table td {
    padding: 10px 8px;
    text-align: center;
    border-bottom: 1px solid var(--lp-border);
  }
  .export-table thead th {
    background: var(--lp-surface);
    color: var(--lp-text-muted);
    font-weight: 600;
  }
  .export-table th:nth-child(2), .export-table td:nth-child(2) { text-align: left; }
  .export-table tbody th { font-weight: 600; }
  .export-table tbody td:last-child { font-weight: 700; color: var(--lp-accent); }

  .export-sponsors {
    margin-top: auto;
    padding: 12px 14px;
    background: #092944;
    color: #fff;
    text-align: center;
    @media (prefers-reduced-motion: no-preference) {
      animation: lp-pop-in 160ms var(--lp-ease) both;
    }
  }
  .export-sponsors small {
    display: block;
    font-size: 10px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    opacity: 0.85;
    margin-bottom: 6px;
  }
  .export-sponsors div {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
  }
  .export-sponsors span {
    padding: 3px 8px;
    border-radius: 999px;
    background: rgb(255 255 255 / 14%);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }
`;
