import React, { useState, useEffect } from "react";
import styled from "styled-components";
import { v } from "../../../../styles/variables";
import { IoMdStopwatch } from "react-icons/io";
import { RiCoinLine, RiErrorWarningLine, RiGroupLine } from "react-icons/ri";
import { Card } from "../../../moleculas/Card";
import { CardHeader } from "../../../moleculas/CardHeader";
import { Btnsave } from "../../../moleculas/Btnsave";
import { Skeleton } from "../../../atomos/Skeleton";
import { notify } from "../../../../lib/notifications/notify.js";
import { parseTournamentConfig } from "../../../../services/torneos/config.js";

export function LigaRulesTab({ active = true, data, onUpdate, loading }) {
  const [config, setConfig] = useState({
    minPlayers: 7,
    maxPlayers: 25,
    maxTeams: 20,
    winPoints: 3,
    drawPoints: 1,
    lossPoints: 0,
    tieBreakType: "normal", // <-- REGRESADO A SU ESTADO ORIGINAL
    horaInicio: "08:00",
    horaFin: "22:00",
    jornadaDurationDays: 7,
    minutosPorTiempo: 45,
    minutosDescanso: 15,
    cambios: "Ilimitados",
    observaciones: ""
  });

  const [isSaving, setIsSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    const parsed = parseTournamentConfig(data?.default_config);
    if (Object.keys(parsed).length > 0) {
      setConfig(prev => ({ ...prev, ...parsed }));
    }
  }, [data?.default_config]);

  const handleChange = (field, value) => {
    setConfig(prev => ({ ...prev, [field]: value }));
    setHasChanges(true);
  };

  const handleSave = async () => {
    const { minPlayersToRegister, maxPlayers } = config;
    const registrationMinimum = Number(minPlayersToRegister);
    if (minPlayersToRegister != null && (
      minPlayersToRegister === "" ||
      !Number.isSafeInteger(registrationMinimum) ||
      registrationMinimum < 0 ||
      registrationMinimum > maxPlayers
    )) {
      notify.error(`Ingresa un mínimo de inscripción entero entre 0 y ${maxPlayers}.`, { duration: 5000 });
      return;
    }

    setIsSaving(true);
    try {
      const success = await onUpdate({
        default_config: minPlayersToRegister == null
          ? config
          : { ...config, minPlayersToRegister: registrationMinimum },
      });
      if (success) {
        setHasChanges(false);
        notify.success("Plantilla de reglas guardada con éxito.", { duration: 5000 });
      }
    } catch {
      notify.error("Error al guardar reglas.", { duration: 5000 });
    } finally {
      setIsSaving(false);
    }
  };

  if (!active) return null;

  if (loading) return <Skeleton width="100%" height="400px" radius="12px" />;

  return (
    <>
      <Card maxWidth="800px">
        <CardHeader Icono={IoMdStopwatch} titulo="Plantilla de Reglas del Torneo" subtitulo="Estos valores se usarán por defecto al crear nuevos torneos en tu liga." />
        
        <FormContainer>
          {hasChanges && (
            <UnsavedWarning>
              <RiErrorWarningLine size={24} />
              <span><strong>Tienes cambios sin guardar.</strong> Haz clic en "Guardar Cambios" para aplicarlos en la plantilla.</span>
            </UnsavedWarning>
          )}

          <SectionTitle><RiGroupLine /> Capacidades y Participantes</SectionTitle>
          <Grid>
            <FormGroup>
              <label htmlFor="league-rule-1">Mínimo de Jugadores</label>
              <input id="league-rule-1" type="number" className="form__field" value={config.minPlayers} onChange={(e) => handleChange('minPlayers', Number(e.target.value))} />
            </FormGroup>
            <FormGroup>
              <label htmlFor="league-rule-min-players-to-register">Min. para Inscribir</label>
              <input
                id="league-rule-min-players-to-register"
                type="number"
                className="form__field"
                min={0}
                max={config.maxPlayers}
                step={1}
                value={config.minPlayersToRegister ?? config.minPlayers}
                onChange={(event) => handleChange("minPlayersToRegister", event.target.value)}
                disabled={isSaving}
              />
            </FormGroup>
            <FormGroup>
              <label htmlFor="league-rule-2">Máximo de Jugadores</label>
              <input id="league-rule-2" type="number" className="form__field" value={config.maxPlayers} onChange={(e) => handleChange('maxPlayers', Number(e.target.value))} />
            </FormGroup>
            <FormGroup>
              <label htmlFor="league-rule-3">Límite Máximo de Equipos</label>
              <input id="league-rule-3" type="number" className="form__field" value={config.maxTeams} onChange={(e) => handleChange('maxTeams', Number(e.target.value))} />
            </FormGroup>
          </Grid>

          <Divider />

          <SectionTitle><RiCoinLine /> Sistema de Puntuación y Desempate</SectionTitle>
          <Grid>
            <FormGroup>
              <label htmlFor="league-rule-4">Puntos por Victoria</label>
              <input id="league-rule-4" type="number" className="form__field" value={config.winPoints} onChange={(e) => handleChange('winPoints', Number(e.target.value))} />
            </FormGroup>
            <FormGroup>
              <label htmlFor="league-rule-5">Puntos por Empate</label>
              <input id="league-rule-5" type="number" className="form__field" value={config.drawPoints} onChange={(e) => handleChange('drawPoints', Number(e.target.value))} />
            </FormGroup>
            <FormGroup>
              <label htmlFor="league-rule-6">Puntos por Derrota</label>
              <input id="league-rule-6" type="number" className="form__field" value={config.lossPoints} onChange={(e) => handleChange('lossPoints', Number(e.target.value))} />
            </FormGroup>
            
            {/* CORREGIDO A DESEMPATE DE PARTIDO */}
            <FormGroup style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="league-rule-7">Desempate de Partido (En caso de empate)</label>
              <select id="league-rule-7" className="form__field" value={config.tieBreakType} onChange={(e) => handleChange('tieBreakType', e.target.value)}>
                <option value="normal">Tradicional (Empate directo)</option>
                <option value="penalties">Penales/Shootouts (Punto Extra)</option>
              </select>
            </FormGroup>
          </Grid>

          <Divider />

          <SectionTitle><IoMdStopwatch /> Tiempos y Horarios</SectionTitle>
          <Grid>
            <FormGroup>
              <label htmlFor="league-rule-8">Hora de Inicio</label>
              <input id="league-rule-8" type="time" className="form__field" value={config.horaInicio} onChange={(e) => handleChange('horaInicio', e.target.value)} />
            </FormGroup>
            <FormGroup>
              <label htmlFor="league-rule-9">Hora LÃ­mite</label>
              <input id="league-rule-9" type="time" className="form__field" value={config.horaFin} onChange={(e) => handleChange('horaFin', e.target.value)} />
            </FormGroup>
            <FormGroup>
              <label htmlFor="league-rule-10">DuraciÃ³n de Jornada (dÃ­as)</label>
              <input id="league-rule-10" type="number" min="1" className="form__field" value={config.jornadaDurationDays} onChange={(e) => handleChange('jornadaDurationDays', Number(e.target.value))} />
            </FormGroup>
          </Grid>

          <Divider />

          <SectionTitle><IoMdStopwatch /> Tiempos, Descansos y Cambios</SectionTitle>
          <Grid>
            <FormGroup>
              <label htmlFor="league-rule-11">Minutos por Tiempo</label>
              <input id="league-rule-11" type="number" className="form__field" value={config.minutosPorTiempo} onChange={(e) => handleChange('minutosPorTiempo', Number(e.target.value))} />
            </FormGroup>
            <FormGroup>
              <label htmlFor="league-rule-12">Minutos de Descanso</label>
              <input id="league-rule-12" type="number" className="form__field" value={config.minutosDescanso} onChange={(e) => handleChange('minutosDescanso', Number(e.target.value))} />
            </FormGroup>
            <FormGroup>
              <label htmlFor="league-rule-13">Opciones de Cambios</label>
              <select id="league-rule-13" className="form__field" value={config.cambios} onChange={(e) => handleChange('cambios', e.target.value)}>
                <option value="Ilimitados">Ilimitados</option>
                <option value="Limitados">Limitados</option>
              </select>
            </FormGroup>
          </Grid>

          <FormGroup>
            <label htmlFor="league-rule-14">Observaciones</label>
            <TextArea id="league-rule-14" className="form__field" value={config.observaciones} onChange={(e) => handleChange('observaciones', e.target.value)} rows="3" placeholder="Reglas adicionales..." />
          </FormGroup>

          <div className="actions-right" style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '30px' }}>
            <Btnsave titulo={isSaving ? "Guardando..." : "Guardar Cambios"} bgcolor={hasChanges ? "#e67e22" : v.colorPrincipal} icono={<v.iconoguardar/>} funcion={handleSave} disabled={isSaving || !hasChanges} />
          </div>
        </FormContainer>
      </Card>
    </>
  );
}

const FormContainer = styled.div` padding-top: 20px; `;
const Grid = styled.div` display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin-bottom: 20px; `;
const FormGroup = styled.div` display: flex; flex-direction: column; gap: 8px; label { font-weight: 600; font-size: 14px; opacity: 0.8; } .form__field { width: 100%; padding: 10px; border-radius: 8px; border: 1px solid ${({theme})=>theme.bg4}; background: ${({theme})=>theme.bg}; color: ${({theme})=>theme.text}; font-size: 14px; } `;
const SectionTitle = styled.h3` display: flex; align-items: center; gap: 8px; font-size: 16px; margin-bottom: 15px; color: ${({theme})=>theme.primary}; `;
const Divider = styled.div` height: 1px; background-color: ${({theme})=>theme.bg4}; margin: 30px 0; `;
const UnsavedWarning = styled.div` display: flex; align-items: center; gap: 12px; background-color: rgba(230, 126, 34, 0.15); border: 1px solid #e67e22; color: #e67e22; padding: 12px 16px; border-radius: 8px; margin-bottom: 20px; `;
const TextArea = styled.textarea` width: 100%; resize: vertical; min-height: 84px; `;
