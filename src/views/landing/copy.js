// src/views/landing/copy.js

import { APP_NAME } from "../../lib/brand.js";

export const landingCopy = {
  nav: {
    links: [
      { label: "Funciones", href: "#producto" },
      { label: "Demo", href: "#preview" },
      { label: "Flujos", href: "#flujos" },
      { label: "Precios", href: "#planes" },
      { label: "Preguntas", href: "#faq" },
    ],
    ctaLogin: "Iniciar sesión",
    ctaPrimary: "Solicitar acceso",
  },
  hero: {
    eyebrow: "",
    titleLine1: "Gestiona tu liga de fútbol",
    titleAccent: "sin complicaciones",
    subtitle:
      "Organiza jornadas, escanea cédulas desde una foto y publica tablas con tus colores y patrocinadores.",
    ctaPrimary: "Solicitar acceso",
    ctaSecondary: "Explorar la demo",
    stats: [
      { key: "leagues", label: "Ligas" },
      { key: "teams", label: "Equipos activos" },
      { key: "matches", label: "Partidos" },
      { key: "players", label: "Jugadores activos" },
    ],
  },
  features: {
    eyebrow: "",
    title: "Lo que distingue a Bracket Unity",
    items: [
      {
        icon: "scan",
        title: "Escaneo de cédulas y roles con IA",
        text: "Lee marcadores, goleadores, tarjetas y cruces desde una foto, validándolos contra el plantel registrado.",
        details: [
          "Lectura asistida de cédulas arbitrales y roles",
          "Revisión de coincidencias antes de guardar",
          "Foto oficial de la cédula archivada en cada partido",
        ],
      },
      {
        icon: "sponsors",
        title: "Imágenes con patrocinadores y tu identidad",
        text: "Exporta tabla general, goleo y horarios en formato Post o Historia (PNG) con los colores de tu liga.",
        details: [
          "Barras superior e inferior para logos de patrocinadores",
          "Recorte automático de fondo en logos y fotos",
          "Formatos listos para WhatsApp y redes sociales",
        ],
      },
      {
        icon: "delegates",
        title: "Delegados por QR y control de planteles",
        text: "Invita a cada equipo con un código QR para que cargue su plantilla sin desordenar tu operación.",
        details: [
          "Bandeja de aprobación para altas y cambios de jugadores",
          "Permisos limitados a un solo equipo por delegado",
          "Pronósticos de clasificación y próximo rival para equipos",
        ],
      },
      {
        icon: "rules",
        title: "Reglas de fútbol 7, rápido y 11",
        text: "Configura torneos a una o dos vueltas con las reglas que realmente se juegan en cancha.",
        details: [
          "Punto extra en penales, repechaje y liguilla con resiembra",
          "Control de doble default, empalmes y reposiciones",
          "Impresión masiva en A4 de pre-cédulas por jornada",
        ],
      },
    ],
  },
  benefits: {
    eyebrow: "",
    title: "Lo que cambia frente a Excel y WhatsApp",
  },
  pricing: {
    eyebrow: "",
    title: "Precios según divisiones",
    subtitle: "Selecciona las divisiones de tu liga y el periodo de pago para ver el plan adecuado.",
    cycles: {
      monthly: { key: "monthly", label: "Mensual", note: "Pago cada mes" },
      semester: { key: "semester", label: "Semestral", note: "Pago cada 6 meses" },
      annual: { key: "annual", label: "Anualidad", note: "Pago cada año" },
    },
    savingLabel: "Ahorras",
    ctaLabel: "Solicitar activación",
    currency: "MXN",
    plans: [
      {
        id: "basico",
        name: "BÁSICO",
        icon: "leaf",
        divisions: "1 División",
        prices: {
          monthly: { amount: 600 },
          semester: { amount: 3300, save: 300, percent: "8.3%" },
          annual: { amount: 6000, save: 1200, percent: "16.7%" },
        },
        features: [
          "Gestión de 1 división",
          "Rol de juegos, tabla y goleo",
          "Cédulas y registro de partidos",
          "Enlace público del torneo",
          "Soporte estándar",
        ],
      },
      {
        id: "intermedio",
        name: "INTERMEDIO",
        icon: "star",
        divisions: "2 Divisiones",
        prices: {
          monthly: { amount: 1050 },
          semester: { amount: 5900, save: 400, percent: "6.3%" },
          annual: { amount: 10800, save: 1800, percent: "14.3%" },
        },
        features: [
          "Gestión de 2 divisiones",
          "Rol de juegos, tabla y goleo",
          "Cédulas, resultados e historial",
          "Delegados por QR y enlace público",
          "Soporte prioritario",
        ],
      },
      {
        id: "profesional",
        name: "PROFESIONAL",
        icon: "shield",
        divisions: "3 Divisiones",
        highlight: true,
        prices: {
          monthly: { amount: 1450 },
          semester: { amount: 8000, save: 700, percent: "8.0%" },
          annual: { amount: 15000, save: 2400, percent: "13.8%" },
        },
        features: [
          "Gestión de 3 divisiones",
          "Escaneo de cédulas y respaldo fotográfico",
          "Imágenes con colores y patrocinadores",
          "Delegados por QR y aprobaciones",
          "Soporte prioritario",
        ],
      },
      {
        id: "regional",
        name: "REGIONAL",
        icon: "trophy",
        divisions: "4 a 5 Divisiones",
        prices: {
          monthly: { amount: 1900 },
          semester: { amount: 10500, save: 900, percent: "7.9%" },
          annual: { amount: 19500, save: 3300, percent: "14.5%" },
        },
        features: [
          "Gestión de 4 a 5 divisiones",
          "Escaneo de cédulas y respaldo fotográfico",
          "Imágenes con colores y patrocinadores",
          "Exportación A4 de pre-cédulas y resumen PDF",
          "Soporte prioritario",
        ],
      },
      {
        id: "elite",
        name: "ÉLITE",
        icon: "crown",
        divisions: "6 a 8 Divisiones",
        prices: {
          monthly: { amount: 2600 },
          semester: { amount: 14500, save: 1100, percent: "7.1%" },
          annual: { amount: 27000, save: 4200, percent: "13.5%" },
        },
        features: [
          "Gestión de 6 a 8 divisiones",
          "Escaneo de cédulas y respaldo fotográfico",
          "Imágenes con colores y patrocinadores",
          "Exportación A4 de pre-cédulas y resumen PDF",
          "Soporte dedicado",
        ],
      },
    ],
    finePrint:
      "Precios en MXN. IVA incluido. La capacidad de equipos y jugadores se ajusta a tu liga al activar la cuenta.",
  },
  faq: {
    eyebrow: "",
    title: "Preguntas frecuentes",
  },
  finalCta: {
    tagline: "Activación guiada",
    title: "Solicita acceso para tu liga",
    subtitle:
      "Indica cuántas divisiones operas y el periodo que prefieres. Te enviaremos los pasos y tu enlace de invitación para configurar tu cuenta de manager.",
    ctaWhatsapp: "Solicitar acceso por WhatsApp",
    ctaCopy: "Copiar mensaje de solicitud",
    ctaEmail: "Enviar solicitud por correo",
    ctaLoginLabel: "¿Ya tienes cuenta de manager o delegado?",
    ctaLoginAction: "Iniciar sesión",
  },
  footer: {
    tagline: `${APP_NAME} — Plataforma de gestión de ligas y torneos de fútbol.`,
    columns: [],
    copyright: `© {year} ${APP_NAME}. Todos los derechos reservados.`,
  },
};
