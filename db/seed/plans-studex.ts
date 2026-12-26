/**
 * The plans as they are on studexconsulting.eu (read on 26 December 2026), with the
 * price a customer pays in the end. The VAT code is the catalogue's usual one: the
 * total is the same with any other, so whoever does the taxes can still change it.
 */
const lines = (...items: string[]) => items.join("\n");
const plan = { vatCode: "standard_21", priceIncludesVat: true } as const;

export const STUDEX_PLANS = [
  {
    ...plan,
    code: "STX-EXPRESS",
    kind: "service",
    name: { es: "Sesión express", ca: "Sessió exprés", en: "Express session" },
    priceCents: 4900,
    includes: {
      es: lines(
        "60 minutos por videollamada",
        "Un tema: carta, Studielink, DUO o piso",
        "Resumen por escrito con los siguientes pasos",
      ),
      ca: lines(
        "60 minuts per videotrucada",
        "Un tema: carta, Studielink, DUO o pis",
        "Resum per escrit amb els passos següents",
      ),
      en: lines(
        "60-minute video call",
        "One topic: letter, Studielink, DUO or housing",
        "Written summary with next steps",
      ),
    },
  },
  {
    ...plan,
    code: "STX-APPLICATION",
    kind: "plan",
    name: { es: "Plan Solicitud", ca: "Pla Sol·licitud", en: "Application plan" },
    priceCents: 39000,
    includes: {
      es: lines(
        "Análisis de perfil y lista de hasta 4 programas",
        "Calendario personal de plazos y documentos",
        "Carta de motivación y CV, con revisiones hasta el plazo",
        "Studielink y portales de cada universidad, paso a paso",
        "Preparación de pruebas de selección (numerus fixus)",
      ),
      ca: lines(
        "Anàlisi de perfil i llista de fins a 4 programes",
        "Calendari personal de terminis i documents",
        "Carta de motivació i CV, amb revisions fins al termini",
        "Studielink i portals de cada universitat, pas a pas",
        "Preparació de proves de selecció (numerus fixus)",
      ),
      en: lines(
        "Profile review and a shortlist of up to 4 programmes",
        "Personal calendar of deadlines and documents",
        "Motivation letter and CV, revised until the deadline",
        "Studielink and each university's portal, step by step",
        "Preparation for selection tests (numerus fixus)",
      ),
    },
  },
  {
    ...plan,
    code: "STX-COMPLETE",
    kind: "plan",
    name: { es: "Plan Completo", ca: "Pla Complet", en: "Complete plan" },
    priceCents: 69000,
    // "Everything in the application plan" is written out: a contract has to say what it is.
    includes: {
      es: lines(
        "Análisis de perfil y lista de hasta 4 programas",
        "Calendario personal de plazos y documentos",
        "Carta de motivación y CV, con revisiones hasta el plazo",
        "Studielink y portales de cada universidad, paso a paso",
        "Preparación de pruebas de selección (numerus fixus)",
        "Estrategia de alojamiento y revisión de anuncios y contratos",
        "Ayuda con DUO, zorgtoeslag y huurtoeslag",
        "Llegada: empadronamiento (BSN), cuenta bancaria y seguro",
        "Seguimiento hasta tu primer mes allí",
      ),
      ca: lines(
        "Anàlisi de perfil i llista de fins a 4 programes",
        "Calendari personal de terminis i documents",
        "Carta de motivació i CV, amb revisions fins al termini",
        "Studielink i portals de cada universitat, pas a pas",
        "Preparació de proves de selecció (numerus fixus)",
        "Estratègia d'allotjament i revisió d'anuncis i contractes",
        "Ajuda amb DUO, zorgtoeslag i huurtoeslag",
        "Arribada: empadronament (BSN), compte bancari i assegurança",
        "Seguiment fins al teu primer mes allà",
      ),
      en: lines(
        "Profile review and a shortlist of up to 4 programmes",
        "Personal calendar of deadlines and documents",
        "Motivation letter and CV, revised until the deadline",
        "Studielink and each university's portal, step by step",
        "Preparation for selection tests (numerus fixus)",
        "Housing strategy and checks on listings and contracts",
        "Help with DUO, zorgtoeslag and huurtoeslag",
        "Arrival: registration (BSN), bank account and insurance",
        "Follow-up until your first month there",
      ),
    },
  },
  {
    ...plan,
    code: "STX-ALLOWANCE",
    kind: "addon",
    name: {
      es: "Ayuda con una prestación (zorgtoeslag, huurtoeslag o DUO)",
      ca: "Ajuda amb una prestació (zorgtoeslag, huurtoeslag o DUO)",
      en: "Help with one allowance (zorgtoeslag, huurtoeslag or DUO)",
    },
    priceCents: 4500,
  },
  {
    ...plan,
    code: "STX-ALLOWANCES",
    kind: "addon",
    name: {
      es: "Ayuda con zorgtoeslag y huurtoeslag juntas",
      ca: "Ajuda amb zorgtoeslag i huurtoeslag juntes",
      en: "Help with zorgtoeslag and huurtoeslag together",
    },
    priceCents: 7500,
  },
] as const;
