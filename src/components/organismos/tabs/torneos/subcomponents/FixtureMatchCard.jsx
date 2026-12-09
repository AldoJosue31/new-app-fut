import React from "react";
import styled from "styled-components";
import { RiCalendarEventLine, RiLock2Line, RiLockUnlockLine } from "react-icons/ri";
import { v } from "../../../../../styles/variables";
import { formatDateWithWeekday, formatTimeTo12Hour } from "../../../../../utils/dateUtils";

export const FixtureMatchCard = ({ 
    match, 
    canDragMatch = true,
    onDragStart, 
    onDragOver, 
    onDrop, 
    onTeamDragStart,
    onTeamDrop,
    toggleLock, 
    isConflict,
    selectedTeamId,
    onTeamClick
}) => {
    const isHighlighted = selectedTeamId && (match.local.id === selectedTeamId || match.visitante.id === selectedTeamId);
    const isLocalBye = match.local.id === "BYE";
    const isVisitBye = match.visitante.id === "BYE";
    const isByeMatch = isLocalBye || isVisitBye;
    const canDragTeam = !match.locked && !match.roundLocked;

    const renderTeamSlot = (side, align) => {
        const team = match[side];
        const dragProps = {
            draggable: canDragTeam,
            onDragStart: (event) => onTeamDragStart(event, match, side),
            onDragOver: (event) => {
                if (!canDragTeam) return;
                event.preventDefault();
                event.stopPropagation();
                event.dataTransfer.dropEffect = "move";
            },
            onDrop: (event) => onTeamDrop(event, match, side),
        };

        if (team.id === "BYE") {
            return <VersusBadge {...dragProps} $isBye>DESCANSA</VersusBadge>;
        }

        return (
            <TeamName
                {...dragProps}
                $align={align}
                $isSelected={team.id === selectedTeamId}
                onClick={(event) => {
                    event.stopPropagation();
                    onTeamClick(team.id);
                }}
                title={team.name}
            >
                {team.name}
            </TeamName>
        );
    };

    return (
        <CardContainer
            draggable={canDragMatch}
            onDragStart={(e) => onDragStart(e, match)}
            onDragOver={onDragOver}
            onDrop={(e) => onDrop(e, match)}
            $isLocked={match.locked}
            $isConflict={isConflict}
            $isBye={isByeMatch}
            $isHighlighted={isHighlighted}
            $canDragMatch={canDragMatch}
        >
            <LockIcon
                type="button"
                disabled={match.roundLocked}
                title={match.scanLocked ? "Desbloquear partido escaneado" : match.locked ? "Desbloquear partido" : "Bloquear partido"}
                aria-label={match.scanLocked ? "Desbloquear partido escaneado" : match.locked ? "Desbloquear partido" : "Bloquear partido"}
                onClick={(e) => { e.stopPropagation(); toggleLock(match); }}
            >
                {match.locked ? <RiLock2Line /> : <RiLockUnlockLine className="unlock" />}
            </LockIcon>
            
            <TeamsRow>
                {(!isLocalBye || !isVisitBye) && renderTeamSlot(isLocalBye ? "visitante" : "local", "left")}
                {!isByeMatch && <VersusBadge>VS</VersusBadge>}
                {renderTeamSlot(isLocalBye ? "local" : "visitante", "right")}
            </TeamsRow>
            {!isByeMatch && match.scanScheduleAccepted && match.scannedDate && match.scannedTime && (
                <ScannedSchedule>
                    <RiCalendarEventLine />
                    <span>{formatDateWithWeekday(match.scannedDate)}</span>
                    <strong>{formatTimeTo12Hour(match.scannedTime)}</strong>
                </ScannedSchedule>
            )}
        </CardContainer>
    );
};

// --- STYLES ---

const CardContainer = styled.div`
    background: ${({ theme, $isConflict, $isLocked, $isBye, $isHighlighted }) => {
        if ($isHighlighted) return `${v.colorPrincipal}20`; // Prioridad al highlight
        if ($isConflict) return `${v.colorError}15`;
        if ($isLocked || $isBye) return theme.bgNav;
        return theme.tournamentDashboard.itemSurface;
    }};
    border: 2px solid ${({ $isConflict, $isLocked, $isHighlighted }) => {
        if ($isHighlighted) return v.colorPrincipal; // Borde fuerte si está seleccionado
        if ($isConflict) return v.colorError;
        if ($isLocked) return `${v.colorPrincipal}50`;
        return 'transparent';
    }};
    border-radius: 8px;
    padding: 10px;
    cursor: ${({ $canDragMatch }) => ($canDragMatch ? "grab" : "default")};
    position: relative;
    box-shadow: ${({ $isHighlighted }) => $isHighlighted ? '0 0 10px rgba(0,0,0,0.1)' : '0 1px 3px rgba(0,0,0,0.05)'};
    user-select: none;
    transition: all 0.2s ease;
    
    /* Escalar ligeramente si está seleccionado para que destaque */
    transform: ${({ $isHighlighted }) => $isHighlighted ? 'scale(1.02)' : 'scale(1)'};
    z-index: ${({ $isHighlighted }) => $isHighlighted ? '10' : '1'};

    &:active {
        cursor: ${({ $canDragMatch }) => ($canDragMatch ? "grabbing" : "default")};
        transform: scale(1.03);
        z-index: 20;
    }
    &:hover { border-color: ${({ theme, $isConflict, $isHighlighted }) => {
        if ($isHighlighted) return v.colorPrincipal;
        if ($isConflict) return v.colorError;
        return theme.tournamentDashboard.jornada.accentStrong;
    }}; }

    .unlock { opacity: 0; transition: opacity 0.2s; }
    &:hover .unlock { opacity: 0.5; }
`;

const TeamsRow = styled.div`
    display: flex; justify-content: space-between; align-items: center; width: 100%; gap: 8px;

    [draggable="true"] {
        cursor: grab;
        &:active { cursor: grabbing; }
    }
`;

const TeamName = styled.div`
    flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    font-weight: ${({ $isSelected }) => $isSelected ? '800' : '500'};
    color: ${({ theme, $isSelected }) => $isSelected ? theme.tournamentDashboard.jornada.accentStrong : theme.text};
    text-align: ${props => props.$align}; 
    font-size: 0.85rem;
    cursor: pointer;
    padding: 2px 4px; border-radius: 4px;

    &:hover { background: ${({ theme }) => theme.bgNav}; }
`;

const VersusBadge = styled.span`
    font-size: ${({ $isBye }) => $isBye ? '0.6rem' : '0.65rem'};
    font-weight: 800; 
    color: ${({ theme }) => theme.text};
    text-transform: uppercase;
    background: ${({ theme, $isBye }) => $isBye ? theme.tournamentDashboard.border : theme.bgNav};
    margin-left: ${({ $isBye }) => $isBye ? 'auto' : '0'};
    padding: 2px 6px; border-radius: 4px;
`;

const LockIcon = styled.button`
    position: absolute; top: -8px; right: -8px; 
    width: 24px; height: 24px; background: ${({ theme }) => theme.bgNav}; border-radius: 50%;
    border: 0; padding: 0;
    display: flex; align-items: center; justify-content: center;
    font-size: 14px; color: ${v.colorPrincipal}; 
    box-shadow: 0 2px 5px rgba(0,0,0,0.15);
    cursor: pointer; z-index: 15;
    transition: transform 0.2s;
    &:hover { transform: scale(1.1); }
    &:disabled { cursor: default; }
    &:disabled:hover { transform: none; }
    &:focus-visible { outline: 3px solid ${v.colorPrincipal}44; outline-offset: 2px; }
`;

const ScannedSchedule = styled.div`
    display:flex;align-items:center;justify-content:center;gap:6px;margin-top:7px;padding-top:7px;border-top:1px solid ${({ theme }) => theme.tournamentDashboard.border};color:${({ theme }) => theme.tournamentDashboard.muted};font-size:.72rem;
    svg{color:${v.colorPrincipal};flex-shrink:0;}strong{color:${({theme})=>theme.text};font-size:.72rem;}
`;
