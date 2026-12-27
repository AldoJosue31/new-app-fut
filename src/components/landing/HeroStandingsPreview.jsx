import React from "react";
import styled from "styled-components";
import { RiArrowDownSFill, RiArrowUpSFill, RiSubtractLine } from "react-icons/ri";

function getZoneColor(index, config) {
  const rank = index + 1;
  if (rank <= config.ascensos) return "#22c55e";
  if (config.zonaLiguilla && rank <= config.clasificados) return "#3b82f6";
  return null;
}

export default function HeroStandingsPreview({ standings = [], config = {} }) {
  return (
    <TableWrapper>
      <StyledTable aria-label="Vista previa de tabla de posiciones">
        <thead>
          <tr>
            <th scope="col" className="team-col">Equipo</th>
            <th scope="col" className="stat-col">PJ</th>
            <th scope="col" className="stat-col">DIF</th>
            <th scope="col" className="stat-col pts-col">PTS</th>
            <th scope="col" className="stat-col optional-mobile">G</th>
            <th scope="col" className="stat-col optional-mobile">E</th>
            <th scope="col" className="stat-col optional-mobile">P</th>
          </tr>
        </thead>
        <tbody>
          {standings.map((team, index) => {
            const zoneColor = getZoneColor(index, config);
            return (
              <tr key={team.id}>
                <td className="team-col">
                  <div className="team-cell">
                    {zoneColor && (
                      <span
                        className="zone-bar"
                        style={{ backgroundColor: zoneColor }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="rank">{index + 1}</span>
                    <span className="trend" aria-hidden="true">
                      {team.tendencia === "up" ? (
                        <RiArrowUpSFill className="up" />
                      ) : team.tendencia === "down" ? (
                        <RiArrowDownSFill className="down" />
                      ) : (
                        <RiSubtractLine className="same" />
                      )}
                    </span>
                    <span
                      className="crest"
                      style={{
                        "--crest-color": team.color,
                        backgroundColor: `${team.color}22`,
                        borderColor: `${team.color}66`,
                      }}
                      aria-hidden="true"
                    >
                      {team.nombre.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="team-name">{team.nombre}</span>
                  </div>
                </td>
                <td className="stat-col">{team.pj}</td>
                <td className={`stat-col ${team.dg > 0 ? "pos" : team.dg < 0 ? "neg" : ""}`}>
                  {team.dg > 0 ? `+${team.dg}` : team.dg}
                </td>
                <td className="stat-col pts-col">{team.pts}</td>
                <td className="stat-col optional-mobile">{team.g}</td>
                <td className="stat-col optional-mobile">{team.e}</td>
                <td className="stat-col optional-mobile">{team.p}</td>
              </tr>
            );
          })}
        </tbody>
      </StyledTable>
    </TableWrapper>
  );
}

const TableWrapper = styled.div`
  width: 100%;
  overflow-x: auto;
`;

const StyledTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  color: var(--lp-text);
  font-size: 13px;

  th,
  td {
    padding: 12px 10px;
    border-bottom: 1px solid var(--lp-border);
    white-space: nowrap;
  }

  thead th {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--lp-text-muted);
    background: var(--lp-bg);
  }

  tbody tr:last-child td {
    border-bottom: none;
  }

  .team-col {
    text-align: left;
  }

  .stat-col {
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .pts-col {
    font-weight: 800;
    color: var(--lp-text);
  }

  .pos {
    color: #15803d;
    font-weight: 700;
  }

  .neg {
    color: #b91c1c;
    font-weight: 700;
  }

  .landing-scope[data-theme="dark"] & .pos {
    color: #4ade80;
  }

  .landing-scope[data-theme="dark"] & .neg {
    color: #f87171;
  }

  .team-cell {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding-left: 8px;
  }

  .zone-bar {
    position: absolute;
    left: -10px;
    top: -12px;
    bottom: -12px;
    width: 4px;
  }

  .rank {
    width: 16px;
    font-weight: 800;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .trend {
    display: inline-flex;
    align-items: center;
    font-size: 14px;
    .up { color: #22c55e; }
    .down { color: #ef4444; }
    .same { color: var(--lp-text-muted); opacity: 0.6; }
  }

  .crest {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    border: 1px solid;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    font-weight: 800;
    flex-shrink: 0;
    color: var(--lp-text);
  }

  .team-name {
    font-weight: 700;
  }

  @media (max-width: 520px) {
    .optional-mobile {
      display: none;
    }
    th,
    td {
      padding: 10px 8px;
    }
  }
`;
