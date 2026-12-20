import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../../../../../lib/supabase/browserClient.js";
import { DEFAULT_LEAGUE_COLOR, normalizeHexColor, extractLogoColor } from "../../../../../../utils/leagueColors.js";

export function useExportTournamentMeta(isOpen, torneoId) {
    const [loading, setLoading] = useState(true);
    const [metaInfo, setMetaInfo] = useState({
        league: "",
        division: "",
        leagueLogo: null,
        leagueColors: null
    });

    const fetchMetaInfo = useCallback(async (signal) => {
        setLoading(true);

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
                        league:league_id (name, logo_url, original_logo_url, primary_color, secondary_color)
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
        } catch (error) {
            if (signal.aborted) return;
            console.error("Error fetching meta info:", error);
            setMetaInfo({ league: "Liga Local", division: "Division Unica", leagueLogo: null, leagueColors: null });
        } finally {
            if (!signal.aborted) setLoading(false);
        }
    }, [torneoId]);

    useEffect(() => {
        if (isOpen) {
            const controller = new AbortController();

            fetchMetaInfo(controller.signal);
            return () => controller.abort();
        }
    }, [fetchMetaInfo, isOpen]);

    return { metaInfo, loading };
}
