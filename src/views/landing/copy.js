// src/views/landing/copy.js

import { APP_NAME } from "../../lib/brand.js";

export const landingCopy = {
  nav: {
    links: [
      { label: "Plataforma", href: "#producto" },
      { label: "Proceso", href: "#como-funciona" },
      { label: "App", href: "#preview" },
      { label: "Ventajas", href: "#ventajas" },
      { label: "Testimonios", href: "#testimonios" },
      { label: "Precios", href: "#planes" },
      { label: "FAQ", href: "#faq" },
    ],
    ctaLogin: "Iniciar sesión",
    ctaStart: "Empieza gratis",
  },
  hero: {
    eyebrow: "",
    titleLine1: "Gestiona tu liga de fútbol",
    titleAccent: "sin complicaciones",
    subtitle:
      "Organiza torneos de fútbol 7, rápido y 11 en México: genera el rol de juegos, registra cédulas y publica tabla de posiciones y goleo en tiempo real.",
    ctaPrimary: "Prueba una demo",
    ctaSecondary: "Inicia sesión",
    stats: [
      { key: "leagues", label: "Ligas" },
      { key: "teams", label: "Equipos activos" },
      { key: "matches", label: "Partidos" },
      { key: "players", label: "Jugadores activos" },
    ],
  },
  features: {
    eyebrow: "",
    title: "Control total de tu torneo",
    items: [
      {
        icon: "trophy",
        title: "Torneos",
        text: "Formatos personalizados para fútbol 7, rápido y 11 con liguillas y repechajes automáticos.",
      },
      {
        icon: "team",
        title: "Equipos",
        text: "Plantillas, delegados, transferencias y control de dorsales centralizado.",
      },
      {
        icon: "calendar",
        title: "Partidos y rol de juegos",
        text: "Resultados, goles, programación de jornadas y cédulas arbitrales listas para imprimir.",
      },
      {
        icon: "chart",
        title: "Estadísticas",
        text: "Tabla general, tabla de goleo y resultados compartibles en tiempo real.",
      },
    ],
  },
  howItWorks: {
    eyebrow: "",
    title: "Comienza en 3 pasos",
    steps: [
      { n: "01", title: "Configura", text: "Crea tu liga y define tus reglas y divisiones." },
      { n: "02", title: "Registra", text: "Agrega equipos, delegados y jugadores." },
      { n: "03", title: "Publica", text: "Genera el rol de juegos y comparte el enlace público." },
    ],
  },
  benefits: {
    eyebrow: "",
    title: "Olvídate de las hojas de cálculo",
    cards: [
      {
        icon: "shield",
        title: "Multi-división",
        text: "Administra ligas municipales y múltiples categorías desde un solo panel.",
      },
      {
        icon: "savings",
        title: "Escalable",
        text: "La plataforma crece al ritmo de tu liga y tus temporadas.",
      },
      {
        icon: "chart-up",
        title: "Datos Seguros",
        text: "Acceso por roles, resguardo en la nube y consulta desde cualquier dispositivo.",
      },
    ],
  },
  testimonial: {
    quote:
      `Con ${APP_NAME} dejamos atrás las hojas de cálculo y ahora Green Sport tiene calendario, resultados y tabla en un solo lugar. Los equipos siempre saben qué sigue.`,
    author: "Felipe Gonzalez",
    role: "Administrador de Liga",
    league: "Green Sport",
  },
  pricing: {
    eyebrow: "",
    title: "Precios transparentes",
    subtitle: "Elige el plan ideal para tu liga en México y paga solo por las divisiones que necesitas.",
    cycles: {
      monthly: { key: "monthly", label: "Mensual", note: "Pago cada mes" },
      semester: { key: "semester", label: "Semestral", note: "Pago cada 6 meses" },
      annual: { key: "annual", label: "Anualidad", note: "Pago cada año" },
    },
    savingLabel: "Ahorras",
    ctaLabel: "Elegir plan",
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
        features: ["Gestión de 1 división", "Plantillas ilimitadas", "Estadísticas básicas", "Soporte estándar"],
      },
      {
        id: "intermedio",
        name: "INTERMEDIO",
        icon: "star",
        divisions: "2 Divisiones",
        prices: {
          monthly: { amount: 1050 },
          semester: { amount: 5100, save: 400, percent: "6.3%" },
          annual: { amount: 10800, save: 1800, percent: "14.3%" },
        },
        features: [
          "Gestión de 2 divisiones",
          "Plantillas ilimitadas",
          "Estadísticas avanzadas",
          "Cédulas de juego",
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
          "Plantillas ilimitadas",
          "Estadísticas avanzadas",
          "Cédulas de juego",
          "Exportación a PDF",
          "Soporte 24/7",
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
          "Plantillas ilimitadas",
          "Estadísticas avanzadas",
          "Cédulas de juego",
          "Exportación a PDF",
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
          annual: { amount: 27000, save: 4200, percent: "13.9%" },
        },
        features: [
          "Gestión de 6 a 8 divisiones",
          "Plantillas ilimitadas",
          "Estadísticas avanzadas",
          "Cédulas de juego",
          "Exportación a PDF",
          "Soporte 24/7",
        ],
      },
    ],
    finePrint: "Precios en MXN. IVA incluido.",
  },
  faq: {
    eyebrow: "",
    title: "Preguntas Frecuentes",
  },
  finalCta: {
    tagline: "Gestión Profesional",
    title: "Lleva tu liga al siguiente nivel",
    subtitle: "Comienza a profesionalizar tu torneo hoy mismo.",
    ctaPrimary: "Crear cuenta",
    ctaSecondary: "Ver planes",
  },
  footer: {
    tagline: `${APP_NAME} — Plataforma de gestión de ligas y torneos de fútbol.`,
    columns: [],
    copyright: `© {year} ${APP_NAME}. Todos los derechos reservados.`,
  },
};
