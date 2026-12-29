// Page de « Base arrière » : le proche suit une sortie. Le code reste dans le navigateur ; le serveur ne voit que du texte chiffré.
// Même format que Suivi.kt dans l'appli.
const SERVEUR = location.hostname === "localhost" ? "ws://localhost:8799" : "wss://api.crampon.workers.dev";
const $ = (id) => document.getElementById(id);
const code = location.hash.slice(1);
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const VIEUX = 120_000;
const mobile = matchMedia("(pointer: coarse)").matches;

function points(s) {
  const n = []; let r = 0, m = 1;
  for (const ch of s) { const c = ABC.indexOf(ch); if (c < 0) return []; r += (c & 31) * m; if (c < 32) { n.push(r % 2 ? -(r + 1) / 2 : r / 2); r = 0; m = 1; } else m *= 32; }
  const pts = []; let la = 0, lo = 0;
  for (let i = 0; i + 1 < n.length; i += 2) { la += n[i]; lo += n[i + 1]; pts.push([lo / 1e5, la / 1e5]); }
  return pts.every((p) => Math.abs(p[1]) <= 85 && Math.abs(p[0]) <= 180) ? pts : [];
}
const deriver = async (usage) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("crampon-" + usage + "-" + code)));
let cle;
async function clair(d) {
  try {
    const b = Uint8Array.from(atob(d.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, cle, b.slice(12)));
  } catch { return null; }
}
const heure = (ms) => new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const km = (m) => (m / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + " km";
const age = (ms) => { const s = Math.max(1, Math.round(ms / 1000)); if (s < 60) return s + " s"; const m = Math.floor(s / 60); return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0"); };
const geo = (a, o) => Math.abs(a).toLocaleString("fr-FR", { minimumFractionDigits: 5, maximumFractionDigits: 5 }) + (a < 0 ? " S, " : " N, ") + Math.abs(o).toLocaleString("fr-FR", { minimumFractionDigits: 5, maximumFractionDigits: 5 }) + (o < 0 ? " O" : " E");

// ---- Ce que l'on sait
let ecart = 0, fin = 0, p = null, prevu = [], morceaux = [], coupe = 0, fini = false, attente = false, alerteVue = 0;
// Ma réponse à l'alerte en cours : { r, etat: "envoi" | "recu" | "garde" | "echec" }
let reponse = null;
const maintenant = () => Date.now() + ecart;
const nom = () => p?.n || "";

// ---- Carte
let map, marque, suivre = true, premiere = true, pretCarte = false;
async function carte() {
  const style = await (await fetch("carte/jour.json")).json();
  style.sprite = new URL("carte/arbres", location.href).href;
  if (style.sources.ign) style.sources.ign.attribution = "© IGN";
  map = new maplibregl.Map({ container: "carte", style, center: [2.5, 46.6], zoom: 4.6, attributionControl: false, maxPitch: 0, dragRotate: false });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
  // Le panneau du bas change de taille : sa position reste au milieu de ce qui se voit
  map.on("resize", () => { if (suivre && p && marque) cadrer(true); });
  map.on("dragstart", () => { suivre = false; $("centrer").hidden = !p; });
  map.once("style.load", () => {
    const avant = style.layers.some((l) => l.id === "nom-ruisseau") ? "nom-ruisseau" : undefined, rond = { "line-cap": "round", "line-join": "round" };
    const ligne = (id, couleur, gros) => {
      map.addSource(id, { type: "geojson", data: trait([]) });
      map.addLayer({ id: id + "1", type: "line", source: id, layout: rond, paint: { "line-color": "#111", "line-width": gros + 3.5 } }, avant);
      map.addLayer({ id: id + "2", type: "line", source: id, layout: rond, paint: { "line-color": couleur, "line-width": gros } }, avant);
    };
    ligne("prevu", "#ff2bd6", 4.5); ligne("fait", "#ffd400", 5.5);
    pretCarte = true; dessiner(); window.pret = true;
  });
}
const trait = (c) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: c.length > 1 ? c : [] } });
function dessiner() {
  if (!pretCarte) return;
  const fait = morceaux.flat();
  if (p && fait.length) fait.push([p.o, p.a]);
  map.getSource("prevu").setData(trait(prevu)); map.getSource("fait").setData(trait(fait));
  $("legende").hidden = p?.s > 0 || p?.z > 0 || !(fait.length && prevu.length);
  if (!p) return;
  if (!marque) {
    const e = document.createElement("div");
    e.innerHTML = '<div class="halo" hidden></div><svg class="fleche" viewBox="-28 -28 56 56" aria-hidden="true"><path d="M0-19 14 15 0 8-14 15z" fill="#ffd400" stroke="#111" stroke-width="3" stroke-linejoin="round"/></svg>';
    marque = new maplibregl.Marker({ element: e, rotationAlignment: "map" }).setLngLat([p.o, p.a]).addTo(map);
  }
  marque.setLngLat([p.o, p.a]).setRotation(p.c || 0);
  if (suivre) cadrer(premiere);
  premiere = false;
}
function cadrer(vite) {
  const o = { center: [p.o, p.a], zoom: premiere ? 14 : map.getZoom(), offset: [0, 30] };
  if (vite) map.jumpTo(o); else map.easeTo({ ...o, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900 });
}
// ---- Répondre à une panne ou à un SOS : deux mots possibles, et rien d'autre (le serveur refuse le reste)
function repondre(r) {
  const moi = (reponse = { r, etat: "envoi" });
  try { if (ws?.readyState !== 1) throw 0; ws.send("o:" + r); } catch { moi.etat = "echec"; }
  setTimeout(() => { if (moi === reponse && moi.etat === "envoi") { moi.etat = "echec"; afficher(); } }, 6000);
  afficher();
}
$("arrive").onclick = () => repondre("arrive");
$("vu").onclick = () => repondre("vu");
$("centrer").onclick = () => { suivre = true; $("centrer").hidden = true; cadrer(); };

// ---- Textes
function afficher() {
  if (fini) return;
  const e = $("etat"), t = maintenant(), vieux = p ? t - p.at + (p.g || 0) * 1000 : 0, perdu = p && vieux > VIEUX, sos = p?.s > 0, panne = !sos && p?.z > 0, alerte = sos || panne, sansGps = perdu && t - p.at < VIEUX;
  const qui = nom() || "Ton proche";
  let titre, sous;
  if (coupe && Date.now() - coupe > 8000) { titre = "Ta connexion est coupée"; sous = p ? "Dernière position reçue il y a " + age(vieux) + ". Nouvel essai…" : "Vérifie ton réseau. Nouvel essai…"; }
  else if (!p) { titre = attente ? "En attente du téléphone" : "Connexion…"; sous = attente ? "La carte s'affichera dès que son téléphone aura du réseau." : ""; }
  else if (sos) { titre = nom() ? nom() + " a besoin d'aide" : "Besoin d'aide"; sous = "SOS envoyé à " + heure(p.s); }
  else if (panne) { titre = nom() ? nom() + " est en panne" : "En panne"; sous = (p.zt ? p.zt + ". " : "") + (nom() ? nom() + " va bien" : "Personne n'est blessé") + ". Signalé à " + heure(p.z); }
  else if (perdu) { titre = "Vu ici il y a " + age(vieux); sous = sansGps ? "Son téléphone ne capte plus le GPS" : "Plus de réseau depuis " + heure(p.at - ecart); }
  else { titre = nom() ? nom() + (p.d ? " est en route" : " se prépare") : "Sortie en cours"; sous = "Position reçue il y a " + age(vieux); }
  if ($("titre").textContent !== titre) $("titre").textContent = titre;
  $("sous").textContent = sous;
  e.className = sos ? "sos" : panne ? "panne" : perdu || coupe && Date.now() - coupe > 8000 ? "vieux" : "";
  document.title = (sos ? "SOS : " : panne ? "Panne : " : "") + titre + ", Crampon";
  $("bas").hidden = !p;
  if (!p) return;
  const halo = marque?.getElement().querySelector(".halo");
  if (halo) { halo.hidden = !(alerte || perdu); halo.style.color = sos ? "#c4161c" : panne ? "#f59a00" : "#3a3a3a"; marque.getElement().querySelector("path").setAttribute("fill", perdu && !alerte ? "#c9cfcb" : "#ffd400"); }
  $("secours").hidden = !alerte; $("secours").style.display = alerte ? "flex" : "none";
  if (alerte) {
    $("pourqui").textContent = sos ? "Sa position, à donner aux secours" : "Sa position";
    $("secours112").hidden = !sos;
    // Un ordinateur ne téléphone pas : on dit quoi faire au lieu d'un bouton sans effet
    if (!mobile) { const b = $("secours112"); b.removeAttribute("href"); b.textContent = "Compose le 112 sur un téléphone"; }
    $("coord").textContent = geo(p.a, p.o);
    $("fraicheur").textContent = "Position d'il y a " + age(vieux) + (p.e > 0 ? ", à " + p.e + " m près" : "") + (p.b != null ? ", batterie " + p.b + " %" : "");
    $("conseil").textContent = panne ? "Appelle " + qui + " pour savoir ce qu'il faut : remorque, outils, essence." : "Essaie d'abord d'appeler " + qui + ". Sans réponse, ou en cas de danger, appelle le 112.";
    $("informer").textContent = "Informe " + (nom() || "ton proche") + " que tu as vu son alerte :";
    const u = p.a + "," + p.o;
    $("yaller").href = /iPhone|iPad|iPod/.test(navigator.userAgent) ? "https://maps.apple.com/?daddr=" + u : "https://www.google.com/maps/dir/?api=1&destination=" + u;
  }
  for (const r of ["arrive", "vu"]) $(r).setAttribute("aria-pressed", String(reponse?.r === r && reponse.etat !== "echec"));
  $("repondu").hidden = !(alerte && reponse);
  if (reponse) $("repondu").textContent = { envoi: "Envoi…", recu: "C'est envoyé sur le téléphone de " + qui + ".", garde: "C'est noté : " + qui + " le verra dès que son téléphone aura du réseau.", echec: "Pas envoyé. Vérifie ton réseau et réessaie." }[reponse.etat];
  const rassure = !alerte && p.y > 0;
  $("info").hidden = !(rassure || (perdu && !alerte));
  $("info").textContent = rassure && p.yr ? "C'est réparé : " + qui + " l'a signalé à " + heure(p.y) + "." : rassure ? "Fausse alerte : " + qui + " a signalé à " + heure(p.y) + " que tout va bien." : sansGps ? "Son téléphone a du réseau, mais pas sa position : il est peut-être à l'abri, ou dans un sac. La carte montre le dernier endroit connu." : "C'est fréquent en forêt et en montagne. La carte montre le dernier endroit connu et se met à jour dès que le téléphone retrouve du réseau.";
  const cases = [perdu ? [heure(p.at - ecart - (p.g || 0) * 1000), "Dernier point"] : [Math.round(p.v || 0) + " km/h", "Vitesse"], p.r != null ? [km(p.r), "Restants"] : [km(p.k || 0), "Parcourus"], [p.b != null ? p.b + " %" : "?", "Batterie"]];
  $("cases").hidden = alerte;
  $("cases").replaceChildren(...cases.map(([a, b]) => { const d = document.createElement("div"), x = document.createElement("b"), y = document.createElement("span"); x.textContent = a; y.textContent = b; d.append(x, y); return d; }));
  $("fin").hidden = alerte; if (alerte) $("legende").hidden = true;
  $("fin").textContent = (p.d ? "Parti à " + heure(p.d) + ". " : "") + "Ce suivi s'arrête à " + heure(fin - ecart) + ", ou avant si " + (nom() || "ton proche") + " l'arrête.";
}
function voile(titre, texte) { fini = true; $("voile").hidden = false; $("vtitre").textContent = titre; $("vtexte").textContent = texte; document.title = titre + ", Crampon"; }
function terminer(m) {
  if (!m) return voile("Ce suivi est terminé", "Sa position et son tracé ont été effacés.");
  const n = m.n, dist = m.k >= 100 ? ", après " + km(m.k) : "";
  if (m.w === "arret") voile(n ? n + " a arrêté le partage" : "Le partage est arrêté", "À " + heure(m.h) + ". La sortie continue peut-être. Sa position et son tracé ont été effacés de cette page.");
  else voile(n ? n + " a terminé sa sortie" : "Sortie terminée", "À " + heure(m.h) + dist + ". Sa position et son tracé ont été effacés de cette page.");
}

// ---- Connexion
let ws, essais = 0, file = Promise.resolve(), battement;
async function recu(m) {
  if (m.la) ecart = m.la - Date.now();
  if (m.fin) fin = m.fin;
  if (m.t === "attente") attente = true;
  else if (m.t === "ok" || m.t === "debut") { if (m.t === "ok") { morceaux = []; prevu = []; } attente = false; }
  else if (m.t === "r") prevu = m.d ? points((await clair(m.d)) || "") : [];
  else if (m.t === "t") morceaux[m.n] = points((await clair(m.d)) || "");
  else if (m.t === "p") {
    const j = JSON.parse((await clair(m.d)) || "null");
    if (!j || !(Math.abs(j.a) <= 85 && Math.abs(j.o) <= 180)) return;
    p = { ...j, n: String(j.n || "").replace(/\p{Cc}/gu, "").trim().slice(0, 20), zt: String(j.zt || "").replace(/\p{Cc}/gu, "").trim().slice(0, 40), at: m.at };
    const a = p.s > 0 ? p.s : p.z > 0 ? p.z : 0;
    if (a !== alerteVue) reponse = null;
    if (!a) alerteVue = 0;
    if (a && a !== alerteVue) { alerteVue = a; suivre = true; navigator.vibrate?.([400, 200, 400, 200, 400]); }
  } else if (m.t === "o") { if (reponse?.r === m.r) reponse.etat = m.recu ? "recu" : "garde"; }
  else if (m.t === "fin") { const d = m.d && JSON.parse((await clair(m.d)) || "null"); if (d) d.n = String(d.n || "").slice(0, 20); ws.onclose = null; return terminer(d); }
  dessiner(); afficher();
}
async function connecter() {
  const id = [...(await deriver("id")).slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  ws = new WebSocket(SERVEUR + "/suivis/" + id);
  const moi = ws;
  ws.onopen = () => { coupe = 0; essais = 0; clearInterval(battement); battement = setInterval(() => { try { moi.send("ping"); } catch {} }, 30_000); };
  // Dans l'ordre d'arrivée, même si le déchiffrement prend des temps différents
  ws.onmessage = (e) => { if (e.data !== "pong") file = file.then(() => recu(JSON.parse(e.data))).catch(() => {}); };
  ws.onclose = () => { if (moi !== ws || fini) return; coupe ||= Date.now(); setTimeout(connecter, [1500, 4000, 8000, 15000][Math.min(essais++, 3)]); afficher(); };
}
// De retour sur la page après une pause : la connexion a pu mourir sans prévenir
document.addEventListener("visibilitychange", () => { if (!document.hidden && !fini && ws && ws.readyState > 1) { essais = 0; connecter(); } afficher(); });
addEventListener("hashchange", () => location.reload());

(async () => {
  if (!/^[0-9A-Za-z]{12}$/.test(code)) return voile("Ce lien est incomplet", "Demande qu'on te le renvoie, et ouvre-le en entier.");
  cle = await crypto.subtle.importKey("raw", await deriver("cle"), "AES-GCM", false, ["decrypt"]);
  carte().catch(() => {});
  connecter();
  setInterval(afficher, 2000);
})();
