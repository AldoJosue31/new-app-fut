import React, { useCallback, useState } from "react";
import { useTheme } from "styled-components";
import { StandingsJornadaSelector } from "../../StandingsJornadaSelector";
import { readStandingsExportSettings, saveStandingsExportSettings } from "./standingsExportPreferences.js";
import { useTorneoStandingsLogic } from "../../../../../../hooks/useTorneoStandingsLogic";
import ExportDesignModal, { ExportDataControl } from "../shared/ExportDesignModal";
import { useExportTournamentMeta } from "../shared/useExportTournamentMeta";

export default function StandingsExportModal({
    isOpen,
    onClose,
    userId,
    torneo,
    equipos,
    partidos,
    jornadas,
    reglas,
    initialJornadaView = "recent"
}) {
    const theme = useTheme();
    const [savedSettings] = useState(() => readStandingsExportSettings({
        userId,
        torneoId: torneo?.id,
        isAppDark: theme.bodyRgba === "32,32,32"
    }));

    const [selectedJornadaView, setSelectedJornadaView] = useState(initialJornadaView);
    const {
        config,
        effectiveJornada,
        jornadasConfirmadasForDropdown,
        tablaGeneral,
        activeJornadaName,
        isCalculating
    } = useTorneoStandingsLogic({
        torneo,
        equipos,
        partidos,
        jornadasProp: jornadas,
        reglas,
        selectedJornadaView
    });

    const { metaInfo, loading, sponsorData } = useExportTournamentMeta(isOpen, torneo?.id);

    const saveSettings = useCallback((settings) => {
        saveStandingsExportSettings({ userId, torneoId: torneo?.id, settings });
    }, [userId, torneo?.id]);

    const getFileName = (isMobileLayout) => {
        const cleanTorneoName = torneo?.name?.replace(/[^a-z0-9_]/gi, "") || "Torneo";
        const cleanJornadaName = (activeJornadaName || "Jornada").split(" (")[0].replace(/\s+/g, "_");
        return `Tabla_${metaInfo.league}_${metaInfo.division}_${cleanTorneoName}_${cleanJornadaName}_${isMobileLayout ? "Story" : "Post"}`.replace(/\s+/g, "_");
    };

    return (
        <ExportDesignModal
            isOpen={isOpen}
            onClose={onClose}
            title="Exportar Tabla General"
            savedSettings={savedSettings}
            onSettingsChange={saveSettings}
            isPreviewLoading={loading || isCalculating}
            leagueColors={metaInfo.leagueColors}
            sponsorData={sponsorData}
            sponsorExportType="standings"
            layoutProps={{
                tablaGeneral,
                torneo,
                config,
                metaInfo: { ...metaInfo, lastJornada: activeJornadaName || "Sin iniciar" }
            }}
            getFileName={getFileName}
            renderDataControls={(isExporting) => (
                <ExportDataControl>
                    <label htmlFor="standings-export-jornada">Jornada <span>a exportar</span></label>
                    <StandingsJornadaSelector
                        id="standings-export-jornada"
                        selected={selectedJornadaView}
                        onChange={setSelectedJornadaView}
                        effectiveJornada={effectiveJornada}
                        jornadasOptions={jornadasConfirmadasForDropdown}
                        disabled={isExporting}
                    />
                </ExportDataControl>
            )}
        />
    );
}
