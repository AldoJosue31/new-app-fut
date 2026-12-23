import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styled from "styled-components";
import { RiArrowLeftSLine, RiArrowRightSLine, RiCloseLine, RiSettings3Line, RiTableLine, RiImageLine, RiPaletteLine, RiEqualizerLine, RiShakeHandsLine } from "react-icons/ri";
import { TournamentModal, ModalFooter } from "../../TournamentModal";
import { exportElementAsPNG } from "../../../../../../utils/imageExporter";
import { DEFAULT_LEAGUE_COLOR } from "../../../../../../utils/leagueColors.js";
import { ExportDownloadButton, ExportPreviewHeader } from "./ExportPreviewHeader";
import StandingsDesignCarousel from "../standings/StandingsDesignCarousel";
import { STANDINGS_TABLE_DESIGNS, STANDINGS_BACKGROUND_DESIGNS, STANDINGS_DESIGN_PRESETS, getStandingsExportAppearance } from "../standings/standingsExportStyles";
import SponsorSettingsControls, { SponsorVisibilityControl } from "./SponsorSettingsControls";
import { getSponsorBands, getSponsorLayoutError, getSponsorSpace, normalizeSponsorSettings } from "../../../../../../utils/sponsorSettings";

const getDesignIndex = (designs, id) => Math.max(0, designs.findIndex((design) => design.id === id));

export default function ExportDesignModal({
    isOpen,
    onClose,
    title,
    savedSettings,
    onSettingsChange,
    isPreviewLoading,
    layoutComponent,
    layoutProps,
    leagueColors,
    sponsorData,
    sponsorExportType,
    renderDataControls,
    getFileName,
    captionId = "standings-style-description",
    contentLabel = "tabla",
    describeStyle = (description) => description
}) {
    const [isDarkExport, setIsDarkExport] = useState(() => savedSettings.themeMode === "dark");
    const [isMobileLayout, setIsMobileLayout] = useState(() => savedSettings.layoutMode === "mobile");
    const [showGeneratedDate, setShowGeneratedDate] = useState(() => savedSettings.showGeneratedDate);
    const [activePanel, setActivePanel] = useState(null);
    const [previewScale, setPreviewScale] = useState(0.3);
    const [isInstantStyleChange, setIsInstantStyleChange] = useState(true);
    const [tableDesignIndex, setTableDesignIndex] = useState(() =>
        getDesignIndex(STANDINGS_TABLE_DESIGNS, savedSettings.tableDesignId));
    const [backgroundDesignIndex, setBackgroundDesignIndex] = useState(() =>
        getDesignIndex(STANDINGS_BACKGROUND_DESIGNS, savedSettings.backgroundDesignId));
    const [activeStyleControl, setActiveStyleControl] = useState("table");
    const [presetIndex, setPresetIndex] = useState(() =>
        getDesignIndex(STANDINGS_DESIGN_PRESETS, savedSettings.presetId));
    const [isCustomizing, setIsCustomizing] = useState(() => savedSettings.designMode === "custom");
    const [useLeagueColors, setUseLeagueColors] = useState(() => savedSettings.useLeagueColors);
    const [sponsorSection, setSponsorSection] = useState('distribution');
    const [isExporting, setIsExporting] = useState(false);
    const [exportError, setExportError] = useState("");

    const exportComponentRef = useRef(null);
    const previewStageRef = useRef(null);
    const selectedLeagueColors = useLeagueColors ? leagueColors : null;
    const sponsorSettings = normalizeSponsorSettings(sponsorData?.settings?.[sponsorExportType]);
    const changeSponsorSettings = (settings) => sponsorData.changeSettings(sponsorExportType, settings);
    const sponsorBands = getSponsorBands(sponsorData?.sponsors, sponsorSettings);
    const sponsorError = getSponsorLayoutError(sponsorBands);
    const sponsorSpace = getSponsorSpace(sponsorBands, isMobileLayout ? 20 : 12);
    const dataRows = sponsorExportType === 'goleadores' ? layoutProps.goleadores?.length : layoutProps.tablaGeneral?.length;
    const estimatedHeight = (isMobileLayout ? 1920 : 1350) - sponsorSpace - (sponsorExportType === 'goleadores' ? 490 : 400);
    const denseSponsors = sponsorSpace > 0 && dataRows > 0 && (layoutProps.visualizationMode === 'pie'
        ? estimatedHeight < (isMobileLayout ? 510 : 285)
        : estimatedHeight / (sponsorExportType === 'goleadores' ? Math.ceil(dataRows / 2) + 1 : dataRows + 1) < 23);
    const sponsorProblem = sponsorError || (denseSponsors ? 'Hay poco espacio para las estadísticas. Reduce los logos o la altura de las barras, o utiliza el formato Historia.' : '');
    const preset = STANDINGS_DESIGN_PRESETS[presetIndex];
    const tableDesign = isCustomizing
        ? STANDINGS_TABLE_DESIGNS[tableDesignIndex]
        : STANDINGS_TABLE_DESIGNS.find((design) => design.id === preset.tableDesign);
    const backgroundDesign = isCustomizing
        ? STANDINGS_BACKGROUND_DESIGNS[backgroundDesignIndex]
        : STANDINGS_BACKGROUND_DESIGNS.find((design) => design.id === preset.backgroundDesign);
    const isChoosingTable = activeStyleControl === "table";
    const selectedStyle = isCustomizing ? (isChoosingTable ? tableDesign : backgroundDesign) : preset;
    const selectedStyleIndex = isCustomizing ? (isChoosingTable ? tableDesignIndex : backgroundDesignIndex) : presetIndex;
    const styleCount = isCustomizing
        ? (isChoosingTable ? STANDINGS_TABLE_DESIGNS.length : STANDINGS_BACKGROUND_DESIGNS.length)
        : STANDINGS_DESIGN_PRESETS.length;
    const previousStyleLabel = isCustomizing ? `Diseño de ${isChoosingTable ? contentLabel : "fondo"} anterior` : "Combinación anterior";
    const nextStyleLabel = isCustomizing ? `Diseño de ${isChoosingTable ? contentLabel : "fondo"} siguiente` : "Combinación siguiente";
    const carouselDesigns = useMemo(() => {
        if (!isCustomizing) return STANDINGS_DESIGN_PRESETS;
        return isChoosingTable
            ? STANDINGS_TABLE_DESIGNS.map((design) => ({ ...design, tableDesign: design.id, backgroundDesign: backgroundDesign.id }))
            : STANDINGS_BACKGROUND_DESIGNS.map((design) => ({ ...design, tableDesign: tableDesign.id, backgroundDesign: design.id }));
    }, [isCustomizing, isChoosingTable, tableDesign.id, backgroundDesign.id]);

    useEffect(() => {
        if (!isOpen) return;
        onSettingsChange({
            themeMode: isDarkExport ? "dark" : "light",
            layoutMode: isMobileLayout ? "mobile" : "desktop",
            showGeneratedDate,
            designMode: isCustomizing ? "custom" : "preset",
            presetId: STANDINGS_DESIGN_PRESETS[presetIndex].id,
            tableDesignId: STANDINGS_TABLE_DESIGNS[tableDesignIndex].id,
            backgroundDesignId: STANDINGS_BACKGROUND_DESIGNS[backgroundDesignIndex].id,
            useLeagueColors,
            sponsorSettings: null
        });
    }, [isOpen, onSettingsChange, isDarkExport, isMobileLayout, showGeneratedDate,
        isCustomizing, presetIndex, tableDesignIndex, backgroundDesignIndex,
        useLeagueColors]);

    const changeStyleMode = (customize) => {
        if (isExporting || customize === isCustomizing) return;
        if (customize) {
            // Start personalizing the combination currently visible in the preview.
            setTableDesignIndex(STANDINGS_TABLE_DESIGNS.findIndex((design) => design.id === preset.tableDesign));
            setBackgroundDesignIndex(STANDINGS_BACKGROUND_DESIGNS.findIndex((design) => design.id === preset.backgroundDesign));
        } else {
            const matchingPresetIndex = STANDINGS_DESIGN_PRESETS.findIndex((design) =>
                design.tableDesign === tableDesign.id && design.backgroundDesign === backgroundDesign.id);
            // An unmatched custom design returns to the last prepared combination.
            if (matchingPresetIndex !== -1) setPresetIndex(matchingPresetIndex);
        }
        setIsCustomizing(customize);
    };

    const cycleStyle = useCallback((direction, instant = false) => {
        if (isExporting) return;
        setIsInstantStyleChange(instant);
        const setIndex = isCustomizing
            ? (isChoosingTable ? setTableDesignIndex : setBackgroundDesignIndex)
            : setPresetIndex;
        setIndex((current) => ((current + direction) % styleCount + styleCount) % styleCount);
    }, [isExporting, isCustomizing, isChoosingTable, styleCount]);

    useEffect(() => {
        if (isOpen) {
            setIsExporting(false);
            setExportError("");
            setActivePanel(null);
            setSponsorSection('distribution');
        }
    }, [isOpen]);

    useEffect(() => {
        const stage = previewStageRef.current;
        if (!isOpen || isPreviewLoading || !stage) return;

        const calculateScale = () => {
            if (!stage.clientWidth || !stage.clientHeight) return;
            const carouselWidthFactor = stage.clientWidth <= 520 ? 1.06 : 1.55;
            const scale = Math.min(
                stage.clientWidth / (1080 * carouselWidthFactor),
                stage.clientHeight / (isMobileLayout ? 1920 : 1350),
                isMobileLayout ? 1 : 0.85
            );
            setPreviewScale((current) => Math.abs(current - scale) < 0.0001 ? current : scale);
        };

        calculateScale();
        const observer = new ResizeObserver(calculateScale);
        observer.observe(stage);
        return () => observer.disconnect();
    }, [isOpen, isMobileLayout, isPreviewLoading]);

    const handleExportPNG = async () => {
        if (exportComponentRef.current && !isExporting && !sponsorProblem) {
            setIsExporting(true);
            setExportError("");
            try {
                await Promise.all([...exportComponentRef.current.querySelectorAll('section[aria-label="Patrocinadores"] img')].map((image) => image.decode()));
                const { page } = getStandingsExportAppearance({
                    themeMode: isDarkExport ? "dark" : "light",
                    tableDesign: tableDesign.id,
                    backgroundDesign: backgroundDesign.id,
                    leagueColors: selectedLeagueColors
                });

                await exportElementAsPNG(exportComponentRef, getFileName(isMobileLayout), page.bg);
            } catch (error) {
                console.error("Error al exportar:", error);
                setExportError("No se pudo descargar la imagen. Inténtalo de nuevo.");
            } finally {
                setIsExporting(false);
            }
        }
    };

    const togglePanel = (panel) => setActivePanel((current) => current === panel ? null : panel);
    const hasSponsors = Boolean(sponsorData?.sponsors?.length || sponsorData?.error);
    const panelTitle = { data: "Datos a exportar", design: "Diseño de la imagen", sponsors: "Patrocinadores" }[activePanel];

    const renderPanel = () => {
        if (activePanel === 'data') return <>
            <div className="data-controls">{renderDataControls?.(isExporting)}</div>
            <GeneratedDateToggle
                type="button" role="switch" aria-checked={showGeneratedDate}
                aria-label={`${showGeneratedDate ? "Ocultar" : "Mostrar"} fecha de generación`}
                onClick={() => setShowGeneratedDate((current) => !current)} disabled={isExporting} $active={showGeneratedDate}
            ><span>Fecha de generación</span><span className="switch" aria-hidden="true"><span /></span></GeneratedDateToggle>
        </>;
        if (activePanel === 'design') return <>
            <div className="panel-group">
                <h4>Modo de diseño</h4>
                <StyleControls role="group" aria-label="Diseño de imagen">
                    <button type="button" aria-pressed={!isCustomizing} onClick={() => changeStyleMode(false)} disabled={isExporting}><RiPaletteLine aria-hidden="true" /> Combinaciones</button>
                    <button type="button" aria-pressed={isCustomizing} onClick={() => changeStyleMode(true)} disabled={isExporting}><RiEqualizerLine aria-hidden="true" /> Personalizar</button>
                </StyleControls>
            </div>
            {isCustomizing && <div className="panel-group">
                <h4>Editar diseño</h4>
                <StyleControls role="group" aria-label={`Cambiar ${contentLabel} y fondo por separado`}>
                    <button type="button" aria-pressed={isChoosingTable} onClick={() => setActiveStyleControl("table")} disabled={isExporting}><RiTableLine aria-hidden="true" /><span>{contentLabel.charAt(0).toUpperCase() + contentLabel.slice(1)}<small>{tableDesign.name}</small></span></button>
                    <button type="button" aria-pressed={!isChoosingTable} onClick={() => setActiveStyleControl("background")} disabled={isExporting}><RiImageLine aria-hidden="true" /><span>Fondo<small>{backgroundDesign.name}</small></span></button>
                </StyleControls>
            </div>}
            <StyleControls $single>
                <button type="button" role="switch" aria-checked={useLeagueColors} aria-label="Usar colores de la liga" onClick={() => setUseLeagueColors((current) => !current)} disabled={isExporting || !leagueColors}>
                    <span className="league-color-swatches" aria-hidden="true"><span style={{ backgroundColor: leagueColors?.primary || DEFAULT_LEAGUE_COLOR }} />{leagueColors?.secondary && <span style={{ backgroundColor: leagueColors.secondary }} />}</span>
                    <span>Colores de la liga</span><span className="switch-label" aria-hidden="true">{useLeagueColors ? "Sí" : "No"}</span>
                </button>
            </StyleControls>
            <p className="panel-hint">Usa las flechas de la vista previa para cambiar {isCustomizing ? (isChoosingTable ? `el diseño de ${contentLabel}` : 'el fondo') : 'de combinación'}.</p>
            <p className="panel-description">{describeStyle(selectedStyle.description)}</p>
        </>;
        if (activePanel === 'sponsors') return sponsorData?.error ? <p role="alert">{sponsorData.error} Puedes exportar sin logos.</p> : <>
            <div className="sponsor-origin"><span role="status">{sponsorData.saveStatus === 'saving' ? 'Guardando en la liga…' : sponsorData.saveStatus === 'error' ? 'Cambios sin guardar' : 'Guardado para todas las divisiones'}</span>{sponsorData.saveStatus === 'error' && <button type="button" className="text-button" onClick={() => changeSponsorSettings(sponsorSettings)} disabled={isExporting}>Reintentar</button>}</div>
            <SponsorVisibilityControl enabled={sponsorSettings.enabled} onChange={(enabled) => changeSponsorSettings({ ...sponsorSettings, enabled })} disabled={isExporting} />
            <StyleControls role="group" aria-label="Configuración de patrocinadores">
                <button type="button" aria-pressed={sponsorSection === 'distribution'} onClick={() => setSponsorSection('distribution')} disabled={isExporting}>Distribución</button>
                <button type="button" aria-pressed={sponsorSection === 'appearance'} onClick={() => setSponsorSection('appearance')} disabled={isExporting}>Apariencia</button>
            </StyleControls>
            <div className="sponsor-controls" key={sponsorSection}><SponsorSettingsControls section={sponsorSection} value={sponsorSettings} onChange={changeSponsorSettings} sponsors={sponsorData.sponsors} disabled={isExporting} /></div>
        </>;
        return null;
    };

    if (!isOpen) return null;

    const exportHeight = isMobileLayout ? 1920 : 1350;

    return (
        <TournamentModal
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            width="1600px"
        >
            <PreviewWrapper>
                {!isPreviewLoading && <ExportToolbar>
                    <nav className="panel-buttons" aria-label="Opciones de exportación">
                        <button type="button" aria-expanded={activePanel === 'data'} onClick={() => togglePanel('data')} disabled={isExporting}><RiSettings3Line aria-hidden="true" /> Datos</button>
                        <button type="button" aria-expanded={activePanel === 'design'} onClick={() => togglePanel('design')} disabled={isExporting}><RiPaletteLine aria-hidden="true" /> Diseño</button>
                        {hasSponsors && <button type="button" aria-expanded={activePanel === 'sponsors'} aria-label={`Patrocinadores ${sponsorSettings.enabled ? 'Visibles' : 'Ocultos'}`} onClick={() => togglePanel('sponsors')} disabled={isExporting}>
                            <RiShakeHandsLine aria-hidden="true" /><span>Patrocinios</span>{sponsorSettings.enabled && <i className="sponsor-dot" aria-hidden="true" />}
                        </button>}
                    </nav>
                    <div className="format-controls"><ExportPreviewHeader isDark={isDarkExport} setIsDark={setIsDarkExport} isMobile={isMobileLayout} setIsMobile={setIsMobileLayout} isExporting={isExporting} showExportAction={false} showInfo={false} inactiveFormatLabel="Post (4:5)" activeFormatLabel="Historia (9:16)" formatTitle="Formato de la imagen" /></div>
                </ExportToolbar>}
                <ExportWorkspace $panelOpen={Boolean(activePanel && !isPreviewLoading)}>
                    <div className="preview-pane">
                <div
                    className="preview-viewport"
                    role="region"
                    aria-roledescription="carrusel"
                    aria-label={isCustomizing ? `Vista previa: diseños de ${isChoosingTable ? contentLabel : "fondo"}` : `Vista previa: combinaciones de ${contentLabel} y fondo`}
                    aria-describedby={isPreviewLoading ? undefined : captionId}
                    tabIndex={isPreviewLoading ? -1 : 0}
                    onKeyDown={(event) => {
                        if (!isPreviewLoading && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
                            event.preventDefault();
                            cycleStyle(event.key === "ArrowLeft" ? -1 : 1, true);
                        }
                    }}
                >
                    {isPreviewLoading ? (
                        <LoadingContainer>
                            <div className="spinner" />
                            <span>Cargando datos...</span>
                        </LoadingContainer>
                    ) : (
                        <>
                            <CarouselArrow
                                type="button"
                                onClick={(event) => cycleStyle(-1, event.detail === 0)}
                                aria-label={previousStyleLabel}
                                title={previousStyleLabel}
                                disabled={isExporting}
                            >
                                <RiArrowLeftSLine aria-hidden="true" />
                            </CarouselArrow>
                            <div className="preview-stage" ref={previewStageRef}>
                                <StandingsDesignCarousel
                                    key={isCustomizing ? activeStyleControl : "presets"}
                                    designs={carouselDesigns}
                                    selectedIndex={selectedStyleIndex}
                                    scale={previewScale}
                                    exportHeight={exportHeight}
                                    instantNavigation={isInstantStyleChange}
                                    exportRef={exportComponentRef}
                                    stageRef={previewStageRef}
                                    onNavigate={cycleStyle}
                                    disabled={isExporting}
                                    layoutComponent={layoutComponent}
                                    layoutProps={{
                                        ...layoutProps,
                                        themeMode: isDarkExport ? "dark" : "light",
                                        layoutMode: isMobileLayout ? "mobile" : "desktop",
                                        showGeneratedDate,
                                        leagueColors: selectedLeagueColors,
                                        sponsorBands
                                    }}
                                />
                            </div>
                            <CarouselArrow
                                type="button"
                                onClick={(event) => cycleStyle(1, event.detail === 0)}
                                aria-label={nextStyleLabel}
                                title={nextStyleLabel}
                                disabled={isExporting}
                            >
                                <RiArrowRightSLine aria-hidden="true" />
                            </CarouselArrow>
                        </>
                    )}
                </div>

                        {!isPreviewLoading && <StyleCaption id={captionId} aria-live="polite" aria-atomic="true">
                            <div><strong>{selectedStyle.name}</strong><span>{selectedStyleIndex + 1} / {styleCount}</span></div>
                        </StyleCaption>}
                        {(exportError || sponsorProblem || sponsorData?.error) && <ExportError role="alert">{exportError || sponsorProblem || `${sponsorData.error} La imagen se exportará sin patrocinadores.`}</ExportError>}
                    </div>
                    {activePanel && !isPreviewLoading && <ExportInspector aria-label={panelTitle}>
                        <div className="inspector-header"><h3>{panelTitle}</h3><button type="button" aria-label="Cerrar panel de configuración" onClick={() => setActivePanel(null)}><RiCloseLine aria-hidden="true" /></button></div>
                        <div className="inspector-body" key={activePanel}>{renderPanel()}</div>
                    </ExportInspector>}
                </ExportWorkspace>
            </PreviewWrapper>
            <ModalFooter>
                <button type="button" className="cancel-btn" onClick={onClose}>
                    Cancelar
                </button>
                <ExportDownloadButton
                    onExport={handleExportPNG}
                    isExporting={isExporting}
                    disabled={isPreviewLoading || Boolean(sponsorProblem)}
                />
            </ModalFooter>
        </TournamentModal>
    );
}

const PreviewWrapper = styled.div`
    width:100%; flex:1; min-height:0; display:flex; flex-direction:column;
    background:${({ theme }) => theme.bgtotal || theme.bg}; overflow:hidden;
`;

const ExportToolbar = styled.div`
    display:flex; align-items:center; justify-content:space-between; gap:12px; flex-shrink:0;
    padding:8px 12px; border-bottom:1px solid ${({ theme }) => theme.color2}; background:${({ theme }) => theme.bgcards};
    .panel-buttons { display:flex; gap:5px; min-width:0; }
    .panel-buttons button { display:inline-flex; align-items:center; justify-content:center; gap:6px; border:1px solid transparent; border-radius:9px; background:transparent; color:${({ theme }) => theme.colorSubtitle}; font:inherit; font-size:.8rem; font-weight:700; padding:8px 12px; min-height:40px; white-space:nowrap; cursor:pointer; transition:background 150ms ease, border-color 150ms ease, transform 120ms cubic-bezier(.23,1,.32,1); }
    .panel-buttons button[aria-expanded='true'] { background:${({ theme }) => theme.bg6}; border-color:${({ theme }) => theme.primary}; color:${({ theme }) => theme.tournamentDashboard?.hero?.accentStrong || theme.text}; }
    .panel-buttons button:hover:not(:disabled) { background:${({ theme }) => theme.bg3}; color:${({ theme }) => theme.text}; }
    .panel-buttons button:active:not(:disabled) { transform:scale(.97); }
    .panel-buttons button:disabled { cursor:not-allowed; opacity:.55; }
    .panel-buttons button:focus-visible { outline:2px solid ${({ theme }) => theme.primary}; outline-offset:2px; }
    .panel-buttons button svg { font-size:1rem; flex:none; }
    .sponsor-dot { display:block; width:6px; height:6px; border-radius:50%; background:#2b9d72; flex:none; }
    .format-controls { min-width:0; }
    .format-controls > div { padding:0; background:transparent; border:0; }
    @media(max-width:720px) {
      flex-direction:column; align-items:stretch; gap:6px; padding:7px 10px;
      .panel-buttons { flex:1; }
      .panel-buttons button { flex:1; padding:6px; min-height:36px; font-size:.76rem; }
      .format-controls > div .right-group { display:grid; grid-template-columns:minmax(0,1fr) 38px; gap:8px; }
    }
    @media(prefers-reduced-motion:reduce) { .panel-buttons button { transition:none; } }
`;

const ExportWorkspace = styled.div`
    flex:1; min-height:0; min-width:0; display:grid; overflow:hidden;
    grid-template-columns:${({ $panelOpen }) => $panelOpen ? 'minmax(0,1fr) clamp(360px, 33vw, 480px)' : 'minmax(0,1fr)'};
    .preview-pane { display:flex; flex-direction:column; min-width:0; min-height:0; overflow:hidden; }
    .preview-viewport { flex:1 1 0; min-height:0; min-width:0; display:grid; grid-template-columns:40px minmax(0,1fr) 40px; grid-template-rows:minmax(0,1fr); gap:10px; align-items:center; padding:10px 16px; overflow:hidden; overscroll-behavior:contain; }
    .preview-viewport:focus-visible { outline:2px solid ${({ theme }) => theme.tournamentDashboard?.primary || theme.primary}; outline-offset:-2px; }
    .preview-stage { position:relative; height:100%; min-height:0; min-width:0; display:flex; align-items:center; justify-content:center; overflow:hidden; }
    @media(max-width:900px) {
      grid-template-columns:minmax(0,1fr);
      grid-template-rows:${({ $panelOpen }) => $panelOpen ? 'minmax(0,1fr) minmax(0,45%)' : 'minmax(0,1fr)'};
      .preview-viewport { grid-template-columns:34px minmax(0,1fr) 34px; gap:4px; padding:6px 7px; }
      .preview-viewport > button { width:34px; height:34px; font-size:23px; }
    }
`;

const ExportInspector = styled.aside`
    min-width:0; min-height:0; display:flex; flex-direction:column; overflow:hidden; border-left:1px solid ${({ theme }) => theme.color2}; background:${({ theme }) => theme.bgcards};
    animation:inspector-in 200ms cubic-bezier(.23,1,.32,1);
    .inspector-header { display:flex; align-items:center; justify-content:space-between; gap:10px; min-height:48px; flex-shrink:0; padding:8px 12px; border-bottom:1px solid ${({ theme }) => theme.color2}; }
    .inspector-header h3 { margin:0; font-size:.9rem; font-weight:700; }
    .inspector-header button { display:grid; place-items:center; background:transparent; color:inherit; border:1px solid ${({ theme }) => theme.color2}; border-radius:8px; cursor:pointer; width:34px; height:34px; flex:none; font-size:1.1rem; }
    .inspector-header button:focus-visible,.text-button:focus-visible { outline:2px solid ${({ theme }) => theme.primary}; outline-offset:2px; }
    .inspector-body { flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; padding:14px; display:flex; flex-direction:column; align-items:stretch; gap:14px; }
    .panel-group { display:flex; flex-direction:column; gap:6px; }
    .panel-group h4 { margin:0; color:${({ theme }) => theme.colorSubtitle}; font-size:.78rem; font-weight:700; }
    .panel-hint,.panel-description { font-size:.77rem; color:${({ theme }) => theme.colorSubtitle}; line-height:1.45; margin:0; }
    .panel-description { border-top:1px solid ${({ theme }) => theme.color2}; padding-top:10px; }
    .sponsor-origin { display:flex; justify-content:space-between; align-items:center; gap:6px; font-size:.73rem; color:${({ theme }) => theme.colorSubtitle}; }
    .sponsor-origin .text-button { border:0; background:transparent; color:${({ theme }) => theme.tournamentDashboard?.hero?.accentStrong || theme.primary}; font:inherit; font-weight:700; cursor:pointer; padding:6px 0; text-decoration:underline; text-underline-offset:3px; white-space:nowrap; }
    .data-controls { display:flex; flex-direction:column; gap:14px; }
    .sponsor-controls { animation:panel-content-in 170ms cubic-bezier(.23,1,.32,1); }
    .sponsor-controls .placement-table { max-height:none; overflow:visible; }
    @keyframes inspector-in { from { opacity:.65; transform:translateX(10px); } to { opacity:1; transform:translateX(0); } }
    @keyframes panel-content-in { from { opacity:.8; transform:translateY(3px); } to { opacity:1; transform:translateY(0); } }
    @media(max-width:900px) {
      border-left:0; border-top:1px solid ${({ theme }) => theme.color2}; border-radius:14px 14px 0 0; animation:inspector-mobile-in 190ms cubic-bezier(.23,1,.32,1);
      .inspector-header { min-height:40px; padding:6px 12px; }
      .inspector-body { padding:10px 14px 14px; gap:10px; }
      @keyframes inspector-mobile-in { from { opacity:.65; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
    }
    @media(prefers-reduced-motion:reduce) { &, .sponsor-controls { animation:none; } }
`;

export const ExportDataControl = styled.div`
    display:flex; flex-direction:column; align-items:stretch; gap:8px; min-width:0;
    label { color:${({ theme }) => theme.tournamentDashboard?.muted || theme.text}; font-size:.82rem; font-weight:700; cursor:pointer; }
    > div { min-width:0; width:100%; }
    select,input { min-height:42px; padding:8px 12px; border:1px solid ${({ theme }) => theme.tournamentDashboard?.border || theme.bg4}; border-radius:9px; background:${({ theme }) => theme.tournamentDashboard?.surface || theme.bgcards || theme.bg}; color:${({ theme }) => theme.text}; font-size:.84rem; font-weight:600; transition:border-color 150ms ease; }
    select:focus-visible,input:focus-visible { outline:2px solid ${({ theme }) => theme.primary}; outline-offset:2px; }
`;

const StyleControls = styled.div`
    display:grid; grid-template-columns:${({ $single }) => $single ? '1fr' : 'repeat(2,minmax(0,1fr))'}; gap:6px;
    button { display:flex; align-items:center; justify-content:center; gap:6px; min-width:0; min-height:42px; padding:8px 9px; border:1px solid ${({ theme }) => theme.color2}; border-radius:9px; background:${({ theme }) => theme.bg3}; color:${({ theme }) => theme.text}; font:inherit; font-size:.77rem; font-weight:650; cursor:pointer; transition:background 150ms ease,border-color 150ms ease,transform 120ms cubic-bezier(.23,1,.32,1); }
    button svg { flex:none; font-size:1rem; }
    button span { min-width:0; text-align:left; }
    button small { display:block; margin-top:2px; font-weight:500; color:${({ theme }) => theme.colorSubtitle}; font-size:.7rem; }
    button[aria-pressed='true'],button[aria-checked='true'] { background:${({ theme }) => theme.bg6}; border-color:${({ theme }) => theme.primary}; color:${({ theme }) => theme.tournamentDashboard?.hero?.accentStrong || theme.text}; }
    button:active:not(:disabled) { transform:scale(.97); }
    button:focus-visible { outline:2px solid ${({ theme }) => theme.primary}; outline-offset:2px; }
    button:disabled { cursor:not-allowed; opacity:.55; }
    .league-color-swatches { display:inline-flex; gap:3px; flex:none; }
    .league-color-swatches > span { width:14px; height:14px; border:1px solid ${({ theme }) => theme.text}; border-radius:50%; }
    .switch-label { margin-left:auto; font-size:.72rem; }
    @media(prefers-reduced-motion:reduce) { button { transition:none; } }
`;

const CarouselArrow = styled.button`
    display: flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 1px solid ${({ theme }) => theme.tournamentDashboard?.border || theme.bg4};
    border-radius: 50%;
    background: ${({ theme }) => theme.tournamentDashboard?.surface || theme.bgcards || theme.bg};
    color: ${({ theme }) => theme.text};
    font-size: 28px;
    cursor: pointer;
    transition: background-color 160ms ease, border-color 160ms ease;

    &:hover:not(:disabled) {
        background: ${({ theme }) => theme.tournamentDashboard?.primarySoft || theme.bg6};
        border-color: ${({ theme }) => theme.tournamentDashboard?.primary || theme.primary};
        color: ${({ theme }) => theme.tournamentDashboard?.hero?.accentStrong || theme.primary};
    }

    &:focus-visible {
        outline: 2px solid ${({ theme }) => theme.tournamentDashboard?.primary || theme.primary};
        outline-offset: 3px;
    }

    &:disabled { cursor: not-allowed; opacity: 0.55; }
`;

const StyleCaption = styled.div`
    padding: 4px 12px 10px;
    text-align: center;
    color: ${({ theme }) => theme.text};
    flex-shrink: 0;

    > div { display: flex; align-items: center; justify-content: center; gap: 10px; }
    strong { font-size: 0.88rem; }
    span { font-size: 0.76rem; font-variant-numeric: tabular-nums; }
    p { margin: 4px 0 0; font-size: 0.78rem; line-height: 1.4; }
    .combination-details { font-size: 0.72rem; }
`;

const ExportError = styled.p`
    margin: 0;
    padding: 8px 18px;
    color: ${({ theme }) => theme.tournamentDashboard?.metrics?.danger || theme.text};
    text-align: center;
    font-size: 0.82rem;
`;

const LoadingContainer = styled.div`
    grid-column: 1 / -1;
    padding: 80px;
    text-align: center;

    .spinner {
        width: 40px;
        height: 40px;
        margin: 0 auto 15px;
        border: 4px solid ${({ theme }) => theme.tournamentDashboard?.border || theme.bg4};
        border-left-color: ${({ theme }) => theme.tournamentDashboard?.primary || theme.primary};
        border-radius: 50%;
        animation: spin-standings-export 1s linear infinite;
    }

    span {
        color: ${({ theme }) => theme.text};
        font-weight: 600;
        opacity: 0.72;
    }

    @keyframes spin-standings-export {
        to { transform: rotate(360deg); }
    }
`;

const GeneratedDateToggle = styled.button`
    width: 100%;
    min-height: 44px;
    padding: 8px 12px;
    border: 0;
    background: ${({ theme }) => theme.tournamentDashboard?.surface || theme.bgcards || theme.bg};
    color: ${({ theme }) => theme.tournamentDashboard?.muted || theme.text};
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    cursor: pointer;
    font-size: 0.82rem;
    font-weight: 800;
    text-align: left;

    .switch {
        width: 36px;
        height: 22px;
        padding: 3px;
        flex: 0 0 auto;
        border: 1px solid ${({ theme }) => theme.tournamentDashboard?.border || theme.bg4};
        border-radius: 999px;
        background: ${({ $active, theme }) => $active
            ? (theme.tournamentDashboard?.primary || theme.primary)
            : (theme.tournamentDashboard?.itemSurface || theme.bg2)};
        box-sizing: border-box;
        transition: background 0.2s ease, border-color 0.2s ease;
    }

    .switch > span {
        display: block;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
        transform: translateX(${({ $active }) => ($active ? "14px" : "0")});
        transition: transform 0.2s ease;
    }

    &:hover:not(:disabled) {
        color: ${({ theme }) => theme.tournamentDashboard?.hero?.accentStrong || theme.tournamentDashboard?.primary || theme.primary};
        background: ${({ theme }) => theme.tournamentDashboard?.itemSurface || theme.bg2};
    }

    &:focus-visible {
        outline: 2px solid ${({ theme }) => theme.tournamentDashboard?.primary || theme.primary};
        outline-offset: -2px;
    }

    &:disabled {
        cursor: not-allowed;
        opacity: 0.55;
    }
`;
