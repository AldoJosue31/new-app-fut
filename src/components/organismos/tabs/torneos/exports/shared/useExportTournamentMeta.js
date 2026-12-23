import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../../../../../lib/supabase/browserClient.js";
import { DEFAULT_LEAGUE_COLOR, normalizeHexColor, extractLogoColor } from "../../../../../../utils/leagueColors.js";
import { loadLeagueSponsors, saveLeagueSponsorSettings } from "../../../../../../services/sponsors.js";
import { normalizeSponsorSettings } from "../../../../../../utils/sponsorSettings.js";
import { notify } from "../../../../../../lib/notifications/notify";

export function useExportTournamentMeta(isOpen, torneoId) {
    const [loading, setLoading] = useState(true);
    const [sponsorData, setSponsorData] = useState({ sponsors: [], settings: {}, error: '' });
    const saveRevision = useRef(0);
    const [metaInfo, setMetaInfo] = useState({
        league: "",
        division: "",
        leagueLogo: null,
        leagueColors: null
    });

    const fetchMetaInfo = useCallback(async (signal) => {
        saveRevision.current += 1;
        setLoading(true);
        setSponsorData({ sponsors: [], settings: {}, error: '' });

        if (!torneoId) {
            setMetaInfo({
                league: "Liga Local",
                division: "Division Unica",
                leagueLogo: null,
                leagueColors: null
            });
            setLoading(false);
            return;
        }

        try {
            const { data: torData, error } = await supabase
                .from("tournaments")
                .select(`
                    id,
                    division:division_id (
                        name,
                        league:league_id (id, name, logo_url, original_logo_url, primary_color, secondary_color)
                    )
                `)
                .eq("id", torneoId)
                .single()
                .abortSignal(signal);
            if (error) throw error;

            const leagueName = torData?.division?.league?.name || "Liga Local";
            const divisionName = torData?.division?.name || "Division Unica";
            const logo =
                torData?.division?.league?.original_logo_url ||
                torData?.division?.league?.logo_url ||
                null;
            let primaryColor = normalizeHexColor(torData?.division?.league?.primary_color);
            if (!primaryColor && logo) {
                try {
                    primaryColor = await extractLogoColor(logo, { signal });
                } catch (colorError) {
                    if (signal.aborted) return;
                    console.debug("No se pudo detectar el color del logo:", colorError.message);
                }
            }
            if (signal.aborted) return;

            setMetaInfo({
                league: leagueName,
                division: divisionName,
                leagueLogo: logo,
                leagueColors: torData?.division?.league ? {
                    primary: primaryColor || DEFAULT_LEAGUE_COLOR,
                    secondary: normalizeHexColor(torData.division.league.secondary_color)
                } : null
            });
            const leagueId = torData?.division?.league?.id;
            if (leagueId) {
                try {
                    const data = await loadLeagueSponsors(leagueId, { signal });
                    if (!signal.aborted) setSponsorData({ ...data, leagueId, error: '', saveStatus: 'saved' });
                } catch (sponsorError) {
                    if (!signal.aborted) {
                        console.error('Error cargando patrocinadores:', sponsorError);
                        setSponsorData({ sponsors: [], settings: {}, error: 'No se pudieron cargar los patrocinadores de la liga.' });
                    }
                }
            }
        } catch (error) {
            if (signal.aborted) return;
            console.error("Error fetching meta info:", error);
            setMetaInfo({ league: "Liga Local", division: "Division Unica", leagueLogo: null, leagueColors: null });
        } finally {
            if (!signal.aborted) setLoading(false);
        }
    }, [torneoId]);

    const changeSponsorSettings = useCallback(async (exportType, value) => {
        const leagueId = sponsorData.leagueId;
        if (!leagueId) return;
        const revision = ++saveRevision.current;
        const settings = normalizeSponsorSettings(value);
        setSponsorData((current) => ({ ...current, settings: { ...current.settings, [exportType]: settings }, saveStatus: 'saving' }));
        try {
            const saved = await saveLeagueSponsorSettings(leagueId, exportType, settings);
            if (revision === saveRevision.current) {
                setSponsorData((current) => ({ ...current, settings: { ...current.settings, [exportType]: saved }, saveStatus: 'saved' }));
            }
        } catch {
            if (revision === saveRevision.current) {
                setSponsorData((current) => ({ ...current, saveStatus: 'error' }));
                notify.error('No se pudo guardar la configuración de patrocinadores. Inténtalo de nuevo.');
            }
        }
    }, [sponsorData.leagueId]);

    useEffect(() => {
        if (isOpen) {
            const controller = new AbortController();

            fetchMetaInfo(controller.signal);
            return () => controller.abort();
        }
    }, [fetchMetaInfo, isOpen]);

    return { metaInfo, loading, sponsorData: { ...sponsorData, changeSettings: changeSponsorSettings } };
}
