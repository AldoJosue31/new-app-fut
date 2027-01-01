import { useState } from "react";
import {
  RiArrowDownSFill,
  RiArrowUpSFill,
  RiCalendarLine,
  RiSubtractLine,
} from "react-icons/ri";
import styled from "styled-components";
import { DynamicTeamLogo } from "../organismos/equipos/DynamicTeamLogo";
import { LeagueCrestIcon, SponsorRibbonIcon } from "./LandingIcons.jsx";
import { useLandingTabs } from "./useLandingTabs";

const TEAMS = [
  { name: "Deportivo Sur", color: "#108dea", pj: 12, won: 10, drawn: 2, lost: 0, diff: 18, pend: 0, trend: "same", scorer: "M. Gómez", goals: 14, opponent: "Unión Valle", score: "3 – 1" },
  { name: "Real Centro", color: "#e7424e", pj: 12, won: 9, drawn: 1, lost: 2, diff: 11, pend: 0, trend: "up", scorer: "C. Ramírez", goals: 11, opponent: "San Pedro", score: "2 – 0" },
  { name: "Atlético FC", color: "#eda52a", pj: 11, won: 8, drawn: 2, lost: 1, diff: 7, pend: 1, trend: "down", scorer: "A. Silva", goals: 9, opponent: "CD Oriente", score: "1 – 1" },
  { name: "Club Unión", color: "#189b76", pj: 12, won: 6, drawn: 2, lost: 4, diff: 4, pend: 0, trend: "up", scorer: "J. Reyes", goals: 7, opponent: "Estrella", score: "2 – 1" },
  { name: "Lobos Norte", color: "#8456d9", pj: 12, won: 5, drawn: 3, lost: 4, diff: -1, pend: 0, trend: "down", scorer: "D. Luna", goals: 6, opponent: "Sporting", score: "0 – 1" },
];

const VIEWS = [
  { label: "Posiciones" },
  { label: "Goleadores" },
  { label: "Resultados" },
];

const DEMO_SPONSORS = [
  "Deportes Central",
  "Canchas del Valle",
  "Hidratación Sur",
];

function getZoneColor(index) {
  if (index < 3) return "#3b82f6";
  if (index === 3) return "#f59e0b";
  return null;
}

export default function HeroStandingsPreview() {
  const { activeIndex: view, tabProps } = useLandingTabs(VIEWS.length);
  const [showSponsors, setShowSponsors] = useState(false);
  const { label } = VIEWS[view];

  return (
    <Board className="lp-board-host" aria-label="Vista previa de una liga">
      <Masthead>
        <LeagueCrestIcon size={40} />
        <div>
          <strong>Liga Municipal</strong>
          <span>Apertura 2026</span>
        </div>
        <span className="round"><RiCalendarLine aria-hidden="true" /> Jornada 12</span>
      </Masthead>

      <Tabs role="tablist" aria-label="Estadísticas de ejemplo" style={{ "--view": view }}>
        {VIEWS.map(({ label: tabLabel }, index) => (
          <button key={tabLabel} {...tabProps(index)} id={`league-tab-${index}`} aria-controls="league-panel">
            {tabLabel}
          </button>
        ))}
      </Tabs>

      <div id="league-panel" role="tabpanel" aria-labelledby={`league-tab-${view}`} tabIndex={0}>
        <PanelMotion key={view}>
        {view === 0 && (
          <StandingsTableEl aria-label={`${label} de la Liga Municipal`}>
            <thead>
              <tr>
                <th scope="col" className="team-col">Equipo</th>
                <th scope="col">PJ</th>
                <th scope="col">DIF</th>
                <th scope="col" title="Partidos Pendientes">Pnd</th>
                <th scope="col" className="pts-col">PTS</th>
                <th scope="col" className="optional-col">G</th>
                <th scope="col" className="optional-col">E</th>
                <th scope="col" className="optional-col">P</th>
              </tr>
            </thead>
            <tbody>
              {TEAMS.map((team, index) => {
                const zoneColor = getZoneColor(index);
                const pts = team.won * 3 + team.drawn;
                return (
                  <tr key={team.name} data-even={index % 2 === 1 ? "true" : undefined}>
                    <th scope="row" className="team-col" style={zoneColor ? { boxShadow: `inset 4px 0 0 ${zoneColor}` } : undefined}>
                      <div className="team-cell">
                        <div className="rank-box">
                          <span className="pos">{index + 1}</span>
                          <span className="trend" aria-hidden="true">
                            {team.trend === "same" && <RiSubtractLine className="same" />}
                            {team.trend === "up" && <RiArrowUpSFill className="up" />}
                            {team.trend === "down" && <RiArrowDownSFill className="down" />}
                          </span>
                        </div>
                        <span className="logo-wrap" aria-hidden="true">
                          <DynamicTeamLogo name={team.name} color={team.color} size={26} />
                        </span>
                        <span className="team-name">{team.name}</span>
                      </div>
                    </th>
                    <td>{team.pj}</td>
                    <td className={team.diff > 0 ? "diff-pos" : team.diff < 0 ? "diff-neg" : ""}>
                      {team.diff > 0 ? `+${team.diff}` : team.diff}
                    </td>
                    <td className={team.pend > 0 ? "pend-active" : "muted"}>{team.pend}</td>
                    <td className="pts-val">{pts}</td>
                    <td className="optional-col muted">{team.won}</td>
                    <td className="optional-col muted">{team.drawn}</td>
                    <td className="optional-col muted">{team.lost}</td>
                  </tr>
                );
              })}
            </tbody>
          </StandingsTableEl>
        )}

        {view === 1 && (
          <SimpleTable aria-label={`${label} de la Liga Municipal`}>
            <thead>
              <tr>
                <th scope="col" aria-label="Posición">#</th>
                <th scope="col" className="left">Jugador</th>
                <th scope="col" className="left">Equipo</th>
                <th scope="col">Goles</th>
              </tr>
            </thead>
            <tbody>
              {TEAMS.map((team, index) => (
                <tr key={team.name} data-even={index % 2 === 1 ? "true" : undefined}>
                  <td className="muted">{index + 1}</td>
                  <th scope="row" className="left">
                    <span className="inline-team">
                      <span aria-hidden="true"><DynamicTeamLogo name={team.name} color={team.color} size={26} /></span>
                      {team.scorer}
                    </span>
                  </th>
                  <td className="left muted">{team.name}</td>
                  <td className="pts-val">{team.goals}</td>
                </tr>
              ))}
            </tbody>
          </SimpleTable>
        )}

        {view === 2 && (
          <SimpleTable aria-label={`${label} de la Liga Municipal`}>
            <thead>
              <tr>
                <th scope="col" className="left">Local</th>
                <th scope="col">Marcador</th>
                <th scope="col" className="right">Visita</th>
              </tr>
            </thead>
            <tbody>
              {TEAMS.map((team, index) => (
                <tr key={team.name} data-even={index % 2 === 1 ? "true" : undefined}>
                  <th scope="row" className="left">
                    <span className="inline-team">
                      <span aria-hidden="true"><DynamicTeamLogo name={team.name} color={team.color} size={26} /></span>
                      {team.name}
                    </span>
                  </th>
                  <td className="pts-val">{team.score}</td>
                  <td className="right muted">{team.opponent}</td>
                </tr>
              ))}
            </tbody>
          </SimpleTable>
        )}
        </PanelMotion>
      </div>

      {showSponsors && (
        <SponsorStrip aria-label="Patrocinadores de ejemplo">
          <span className="sponsor-caption">Patrocinadores</span>
          <ul>
            {DEMO_SPONSORS.map((sponsor) => (
              <li key={sponsor}>{sponsor}</li>
            ))}
          </ul>
        </SponsorStrip>
      )}

      <Footnote>
        {view === 0 ? (
          <div className="zones">
            <span className="zone-badge liguilla">Liguilla</span>
            <span className="zone-badge repechaje">Repechaje</span>
          </div>
        ) : (
          <span className="zone-badge liguilla">{view === 1 ? "Top 5" : "Jornada 12"}</span>
        )}
        <button
          type="button"
          className="sponsor-toggle lp-icon-host"
          aria-pressed={showSponsors}
          onClick={() => setShowSponsors((current) => !current)}
        >
          <SponsorRibbonIcon size={20} />
          Vista con patrocinadores
        </button>
        <small>Datos de ejemplo</small>
      </Footnote>
    </Board>
  );
}

const Board = styled.aside`
  container-type: inline-size;
  grid-column: 2;
  grid-row: 1 / span 2;
  background: var(--lp-surface);
  border: 1px solid var(--lp-border);
  border-radius: 18px;
  box-shadow: var(--lp-shadow);
  overflow: clip;
  [role="tabpanel"]:focus-visible { outline-offset: -3px; }

  @media (max-width: 900px) {
    grid-column: 1;
    grid-row: auto;
    border-radius: 16px;
  }
`;

const Masthead = styled.div`
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  gap: 14px;
  align-items: center;
  background: linear-gradient(108deg, #072749, #074981);
  color: #fff;
  padding: 20px 24px;
  font-size: 14px;

  &::before {
    content: "";
    position: absolute;
    z-index: -1;
    left: 51%;
    top: 50%;
    width: 132px;
    height: 132px;
    border-radius: 50%;
    border: 2px solid rgb(136 210 255 / 15%);
    transform: translate(-50%, -50%);
  }

  &::after {
    content: "";
    position: absolute;
    z-index: -1;
    left: 51%;
    width: 2px;
    height: 180%;
    transform: translateX(-50%) rotate(25deg);
    background: rgb(136 210 255 / 15%);
  }

  > svg { flex: none; }
  strong { display: block; font-size: 20px; line-height: 1.3; letter-spacing: -0.025em; }
  div span { color: #c6e3fa; }
  .round {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 500;
    margin-left: auto;
  }
  .round svg { color: #8addff; font-size: 18px; }

  @container (max-width: 440px) {
    padding: 15px;
    font-size: 12px;
    gap: 10px;
    strong { font-size: 16px; }
    > svg { width: 30px; height: 30px; }
    .round { gap: 5px; }
    &::before, &::after { left: 62%; }
  }
  @container (max-width: 330px) {
    padding-inline: 12px;
    > svg { display: none; }
  }
`;

const Tabs = styled.div`
  position: relative;
  display: flex;
  border-bottom: 1px solid var(--lp-border);
  &::after {
    content: "";
    position: absolute;
    bottom: -1px;
    height: 3px;
    width: 33.333%;
    background: var(--lp-hero-blue);
    transform: translateX(calc(var(--view) * 100%));
    transition: transform 180ms var(--lp-ease);
  }
  &:has(:focus-visible)::after { transition: none; }
  button {
    flex: 1;
    min-width: 0;
    padding: 0;
    min-height: 48px;
    border: none;
    background: transparent;
    font-size: clamp(12px, 3.3cqi, 14px);
    font-weight: 600;
    color: var(--lp-text-muted);
    transition: color 150ms ease, background-color 150ms ease;
  }
  button[aria-selected="true"] { color: var(--lp-accent); }
  button:focus-visible { outline-offset: -4px; }
  @media (hover: hover) and (pointer: fine) {
    button:hover { background: var(--lp-bg); }
  }
`;

const PanelMotion = styled.div`
  @media (prefers-reduced-motion: no-preference) {
    animation: lp-tab-in 170ms var(--lp-ease) both;
  }
`;

const StandingsTableEl = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
  font-size: clamp(12px, 2.8cqi, 13.5px);

  thead th {
    height: 38px;
    padding: 0 6px;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--lp-text-muted);
    background: var(--lp-bg);
    border-bottom: 1px solid var(--lp-border);
    text-align: center;
    white-space: nowrap;
  }

  thead th.team-col { text-align: left; padding-left: 16px; }
  thead th.pts-col { color: var(--lp-accent); }

  tbody tr {
    height: 52px;
    border-bottom: 1px solid var(--lp-border);
    background: var(--lp-surface);
  }

  tbody tr[data-even="true"] {
    background: var(--lp-bg);
  }

  tbody td, tbody th {
    padding: 0 6px;
    text-align: center;
    white-space: nowrap;
  }

  tbody th.team-col {
    text-align: left;
    padding-left: 12px;
    font-weight: 600;
  }

  .team-cell {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .rank-box {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 28px;
  }

  .pos {
    font-weight: 700;
    font-size: 12px;
    color: var(--lp-text-muted);
    width: 14px;
    text-align: right;
  }

  .trend {
    display: inline-flex;
    align-items: center;
    font-size: 14px;
  }
  .trend .up { color: #16a34a; }
  .trend .down { color: #dc2626; }
  .trend .same { color: var(--lp-text-muted); font-size: 11px; opacity: 0.7; }

  .logo-wrap { display: inline-flex; flex: none; }
  .logo-wrap svg { filter: none !important; }

  .team-name {
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--lp-text);
  }

  .diff-pos { color: #15803d; font-weight: 600; }
  .diff-neg { color: #b91c1c; font-weight: 600; }
  .pend-active { color: #b45309; font-weight: 700; }
  .muted { color: var(--lp-text-muted); }
  .pts-val { font-weight: 800; font-size: 1.08em; color: var(--lp-accent); }

  .landing-scope[data-theme="dark"] & {
    .diff-pos { color: #4ade80; }
    .diff-neg { color: #f87171; }
    .pend-active { color: #fbbf24; }
  }

  @container (max-width: 470px) {
    .optional-col { display: none; }
    tbody tr { height: 48px; }
    tbody th.team-col { padding-left: 10px; }
    .logo-wrap svg { width: 22px; height: 22px; }
  }
`;

const SimpleTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
  font-size: clamp(12px, 2.8cqi, 13.5px);

  thead th {
    height: 38px;
    padding: 0 12px;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--lp-text-muted);
    background: var(--lp-bg);
    border-bottom: 1px solid var(--lp-border);
    text-align: center;
    white-space: nowrap;
  }

  tbody tr {
    height: 52px;
    border-bottom: 1px solid var(--lp-border);
    background: var(--lp-surface);
  }
  tbody tr[data-even="true"] { background: var(--lp-bg); }

  th, td { padding: 0 12px; text-align: center; white-space: nowrap; }
  .left { text-align: left; }
  .right { text-align: right; }
  .muted { color: var(--lp-text-muted); }
  .pts-val { font-weight: 800; font-size: 1.08em; color: var(--lp-accent); }

  .inline-team {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
  }
  .inline-team svg { filter: none !important; }

  @container (max-width: 440px) {
    th, td { padding: 0 8px; }
    tbody tr { height: 48px; }
  }
`;

const SponsorStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 11px clamp(14px, 4cqi, 22px);
  background: var(--lp-tint);
  border-bottom: 1px solid var(--lp-border);

  @media (prefers-reduced-motion: no-preference) {
    animation: lp-pop-in 160ms var(--lp-ease) both;
  }

  .sponsor-caption {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--lp-accent);
  }

  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    padding: 4px 10px;
    border-radius: 999px;
    border: 1px solid var(--lp-border);
    background: var(--lp-surface);
    color: var(--lp-text);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }
`;

const Footnote = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 10px;
  min-height: 50px;
  padding: 8px clamp(12px, 3.5cqi, 20px);
  color: var(--lp-text-muted);
  font-size: clamp(11px, 2.7cqi, 12.5px);

  .zones {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .zone-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 600;
    color: var(--lp-text);
  }
  .zone-badge::before {
    content: "";
    width: 9px;
    height: 9px;
    border-radius: 2px;
  }
  .zone-badge.liguilla::before { background: #3b82f6; }
  .zone-badge.repechaje::before { background: #f59e0b; }

  .sponsor-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 4px 10px;
    border: 1px solid var(--lp-border);
    border-radius: 999px;
    background: var(--lp-bg);
    color: var(--lp-text);
    font-size: 12px;
    font-weight: 600;
    transition: border-color 150ms ease, background-color 150ms ease, color 150ms ease;
  }

  .sponsor-toggle[aria-pressed="true"] {
    background: var(--lp-tint);
    border-color: var(--lp-accent);
    color: var(--lp-accent);
  }

  .sponsor-toggle svg { font-size: 15px; flex: none; }

  @media (hover: hover) and (pointer: fine) {
    .sponsor-toggle:hover {
      border-color: var(--lp-accent);
      color: var(--lp-accent);
    }
  }

  small {
    font-size: inherit;
    white-space: nowrap;
  }

  @container (max-width: 470px) {
    gap: 6px 8px;
    .sponsor-toggle { order: 3; width: 100%; justify-content: center; min-height: 40px; }
  }
`;
