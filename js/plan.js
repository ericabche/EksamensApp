/* Viser frister og ukeplan ut fra data/plan.json.
   Fagkoder slås opp i data/fag.json, så planen bruker samme id-er som resten av sida.
   Avkryssinger lagres i nettleseren (localStorage) og følger ikke med til andre enheter. */

const el = {
  status: document.getElementById("status"),
  frister: document.getElementById("frister"),
  fristliste: document.querySelector(".fristliste"),
  visPasserte: document.getElementById("visPasserte"),
  uker: document.getElementById("uker"),
  ukeliste: document.querySelector(".ukeliste"),
  feil: document.getElementById("feil"),
};

const MANEDER = ["jan", "feb", "mar", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "des"];
const DAGER = ["søn", "man", "tir", "ons", "tor", "fre", "lør"];

const idag = startPaDagen(new Date());
let plan = null;
let fagkoder = {};
let visPasserte = false;

start();

async function start() {
  try {
    const [planSvar, fagSvar] = await Promise.all([
      fetch("data/plan.json"),
      fetch("data/fag.json"),
    ]);
    if (!planSvar.ok) throw new Error(`data/plan.json svarte ${planSvar.status}`);

    plan = await planSvar.json();

    /* Faglista er bare til visning av koder. Mangler den, vises id-en i stedet. */
    if (fagSvar.ok) {
      const fag = await fagSvar.json();
      fagkoder = Object.fromEntries(fag.map((f) => [f.id, f]));
    }
  } catch (e) {
    visFeil(e);
    return;
  }

  el.visPasserte.addEventListener("click", () => {
    visPasserte = !visPasserte;
    tegnFrister();
  });

  tegnFrister();
  tegnUker();
  el.status.textContent = lagStatustekst();
}

/* ---------- Frister ---------- */

function tegnFrister() {
  const alle = plan.frister ?? [];
  const daterte = alle
    .filter((f) => f.dato)
    .sort((a, b) => a.dato.localeCompare(b.dato));
  const udaterte = alle.filter((f) => !f.dato);

  const passerte = daterte.filter((f) => tilDato(f.dato) < idag);
  const synlige = visPasserte ? daterte : daterte.filter((f) => tilDato(f.dato) >= idag);

  el.fristliste.replaceChildren(...synlige.map(lagFristrad), ...udaterte.map(lagFristrad));

  el.visPasserte.hidden = passerte.length === 0;
  el.visPasserte.textContent = visPasserte
    ? "Skjul passerte frister"
    : `Vis passerte frister (${passerte.length})`;

  el.frister.hidden = false;
}

function lagFristrad(frist) {
  const rad = document.createElement("li");
  rad.className = `frist ${frist.type ?? ""}`;

  const dato = document.createElement("div");
  dato.className = "fristdato";
  if (frist.dato) {
    const d = tilDato(frist.dato);
    const dag = document.createElement("span");
    dag.className = "dagnr";
    dag.textContent = `${d.getDate()}. ${MANEDER[d.getMonth()]}`;
    const ukedag = document.createElement("span");
    ukedag.textContent = DAGER[d.getDay()] + (frist.tid ? ` ${frist.tid}` : "");
    dato.append(dag, ukedag);
  } else {
    const dag = document.createElement("span");
    dag.className = "dagnr usikker";
    dag.textContent = "Ingen dato";
    const anslag = document.createElement("span");
    anslag.textContent = frist.anslag ?? "";
    dato.append(dag, anslag);
  }

  const innhold = document.createElement("div");
  innhold.className = "fristinnhold";

  const tittel = document.createElement("p");
  tittel.className = "fristtittel";
  if (frist.fag) {
    const kode = document.createElement("span");
    kode.className = "fristkode";
    kode.textContent = fagkoder[frist.fag]?.kode ?? frist.fag.toUpperCase();
    tittel.append(kode, " ");
  }
  tittel.append(frist.tittel);
  innhold.append(tittel);

  if (frist.detaljer) innhold.append(lagAvsnitt("fristdetaljer", frist.detaljer));
  if (frist.merknad) innhold.append(lagAvsnitt("fristmerknad", frist.merknad));

  const igjen = document.createElement("p");
  igjen.className = "igjen";
  igjen.textContent = frist.dato ? dagerIgjenTekst(tilDato(frist.dato)) : "";

  rad.append(dato, innhold, igjen);

  /* Innleveringer kan krysses av. Hendelser og eksamensstart er bare informasjon. */
  if (frist.type === "innlevering") {
    const id = `frist:${frist.id}`;
    const levert = hent(id);
    const boks = lagAvkrysning(id, "Levert", levert, (verdi) => {
      rad.classList.toggle("levert", verdi);
    });
    innhold.append(boks);
    rad.classList.toggle("levert", levert);
  }

  if (frist.dato) {
    const dager = dagerMellom(idag, tilDato(frist.dato));
    if (dager < 0) rad.classList.add("passert");
    else if (dager <= 7) rad.classList.add("snart");
  }

  return rad;
}

/* ---------- Ukeplan ---------- */

function tegnUker() {
  const uker = plan.uker ?? [];
  const naa = gjeldendeUke(uker);

  el.ukeliste.replaceChildren(...uker.map((uke) => lagUke(uke, naa)));
  el.uker.hidden = false;
}

function lagUke(uke, naa) {
  const boks = document.createElement("details");
  boks.className = "uke";
  boks.id = `uke${uke.uke}`;
  if (uke === naa) {
    boks.open = true;
    boks.classList.add("denne");
  }
  if (tilDato(uke.til) < idag) boks.classList.add("ferdig");

  const oppsummering = document.createElement("summary");
  const navn = document.createElement("span");
  navn.className = "ukenavn";
  navn.textContent = `Uke ${uke.uke}`;
  const datoer = document.createElement("span");
  datoer.className = "ukedatoer";
  datoer.textContent =
    kortDato(uke.fra) + " – " + kortDato(uke.til) + (uke.okt ? ` · økt ${uke.okt} av 14` : "");
  const fremdrift = document.createElement("span");
  fremdrift.className = "ukefremdrift";
  oppsummering.append(navn, datoer, fremdrift);
  if (uke === naa) {
    const merke = document.createElement("span");
    merke.className = "dennemerke";
    merke.textContent = "Denne uka";
    navn.append(" ", merke);
  }

  const innhold = document.createElement("div");
  innhold.className = "ukeinnhold";

  if (uke.labber) innhold.append(lagAvsnitt("ukelabber", uke.labber));

  const tema = Object.entries(uke.tema ?? {});
  if (tema.length) {
    innhold.append(lagUndertittel("Tema i forelesning"));
    const liste = document.createElement("ul");
    liste.className = "temaliste";
    for (const [fag, tekst] of tema) {
      const punkt = document.createElement("li");
      const kode = document.createElement("span");
      kode.className = "fristkode";
      kode.textContent = fagkoder[fag]?.kode ?? fag.toUpperCase();
      punkt.append(kode, " ", tekst);
      liste.append(punkt);
    }
    innhold.append(liste);
  }

  const gjoremal = uke.gjoremal ?? [];
  if (gjoremal.length) {
    innhold.append(lagUndertittel("Bør være gjort"));
    const liste = document.createElement("div");
    liste.className = "gjoremal";

    const oppdater = () => {
      const bokser = liste.querySelectorAll("input");
      const gjort = [...bokser].filter((b) => b.checked).length;
      fremdrift.textContent = `${gjort}/${bokser.length}`;
      boks.classList.toggle("alt-gjort", gjort === bokser.length);
    };

    gjoremal.forEach((g, i) => {
      const id = `uke:${uke.uke}:${i}`;
      const kode = g.fag ? (fagkoder[g.fag]?.kode ?? g.fag.toUpperCase()) + " " : "";
      liste.append(lagAvkrysning(id, kode + g.tekst, hent(id), oppdater));
    });

    innhold.append(liste);
    oppdater();
  }

  boks.append(oppsummering, innhold);
  return boks;
}

/* Uka som inneholder dagens dato. Før semesteret vises første uke, etter vises siste. */
function gjeldendeUke(uker) {
  if (uker.length === 0) return null;
  const funnet = uker.find((u) => tilDato(u.fra) <= idag && idag <= tilDato(u.til));
  if (funnet) return funnet;
  return idag < tilDato(uker[0].fra) ? uker[0] : uker[uker.length - 1];
}

/* ---------- Statuslinje ---------- */

function lagStatustekst() {
  const neste = (plan.frister ?? [])
    .filter((f) => f.type === "innlevering" && f.dato && tilDato(f.dato) >= idag)
    .filter((f) => !hent(`frist:${f.id}`))
    .sort((a, b) => a.dato.localeCompare(b.dato))[0];

  const uke = gjeldendeUke(plan.uker ?? []);
  const deler = [];
  if (uke) deler.push(`Uke ${uke.uke}`);
  if (neste) {
    const kode = fagkoder[neste.fag]?.kode ?? "";
    deler.push(`neste innlevering: ${kode} ${neste.tittel.split(":")[0]} ${dagerIgjenTekst(tilDato(neste.dato))}`);
  } else {
    deler.push("ingen innleveringer igjen med dato");
  }
  return deler.join(" · ") + ".";
}

/* ---------- Hjelpere ---------- */

function lagAvkrysning(id, tekst, avkrysset, vedEndring) {
  const etikett = document.createElement("label");
  etikett.className = "avkrysning";
  const boks = document.createElement("input");
  boks.type = "checkbox";
  boks.id = id;
  boks.checked = avkrysset;
  const span = document.createElement("span");
  span.textContent = tekst;
  boks.addEventListener("change", () => {
    lagre(id, boks.checked);
    vedEndring(boks.checked);
  });
  etikett.append(boks, span);
  return etikett;
}

function lagAvsnitt(klasse, tekst) {
  const p = document.createElement("p");
  p.className = klasse;
  p.textContent = tekst;
  return p;
}

function lagUndertittel(tekst) {
  const h = document.createElement("h3");
  h.className = "ukeundertittel";
  h.textContent = tekst;
  return h;
}

/* "2026-11-17" tolkes som lokal dato. new Date("2026-11-17") ville blitt UTC midnatt
   og kunne havnet på feil dag. */
function tilDato(tekst) {
  const [aar, mnd, dag] = tekst.split("-").map(Number);
  return new Date(aar, mnd - 1, dag);
}

function startPaDagen(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function dagerMellom(fra, til) {
  return Math.round((til - fra) / 864e5);
}

function dagerIgjenTekst(dato) {
  const dager = dagerMellom(idag, dato);
  if (dager < 0) return "passert";
  if (dager === 0) return "i dag";
  if (dager === 1) return "i morgen";
  return `om ${dager} dager`;
}

function kortDato(tekst) {
  const d = tilDato(tekst);
  return `${d.getDate()}. ${MANEDER[d.getMonth()]}`;
}

/* localStorage kan være blokkert (privat vindu o.l.). Da virker sida, men husker ikke. */
function hent(nokkel) {
  try {
    return localStorage.getItem(`plan:${nokkel}`) === "1";
  } catch (e) {
    return false;
  }
}

function lagre(nokkel, verdi) {
  try {
    if (verdi) localStorage.setItem(`plan:${nokkel}`, "1");
    else localStorage.removeItem(`plan:${nokkel}`);
  } catch (e) {
    /* Ingenting å gjøre. Avkryssingen gjelder bare til sida lastes på nytt. */
  }
}

function visFeil(feilen) {
  el.status.textContent = "";
  if (feilen instanceof TypeError) {
    el.feil.innerHTML =
      "Kom ikke til <code>data/plan.json</code>. Åpner du siden rett fra filsystemet, " +
      "blokkerer nettleseren lesing av JSON-filer. Kjør <code>python3 -m http.server</code> " +
      "i prosjektmappa, eller bruk Live Server.";
  } else if (feilen instanceof SyntaxError) {
    el.feil.innerHTML =
      "<code>data/plan.json</code> ble hentet, men er ikke gyldig JSON: " +
      feilen.message +
      ". Et komma for mye etter siste element er den vanligste årsaken.";
  } else {
    el.feil.textContent = "Kunne ikke laste planen: " + feilen.message;
  }
  console.error(feilen);
  el.feil.hidden = false;
}
