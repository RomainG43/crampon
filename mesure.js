// Compteur anonyme de crampongps.com : des totaux par jour, sans cookie ni identifiant. Rien n'est lu ni écrit sur l'appareil.
// N'envoie jamais ce qui suit le # (clé d'un trajet, d'un groupe, d'un ami), et ne compte pas ces liens. Pas sur la page de suivi.
(() => {
  if (location.hostname !== "crampongps.com" && !window.essaiMesure || document.documentElement.classList.contains("lien") || navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
  let page = location.pathname.replace(/^\/|\/$|\.html$/g, "").replace(/^index$/, "") || "accueil"; if (page === "pc" && innerWidth <= 860) page = "pc-telephone";
  const envoyer = d => { try { navigator.sendBeacon("/compteur", JSON.stringify({ p: page, ...d })); } catch { /* tant pis */ } };
  let de = ""; try { de = document.referrer ? new URL(document.referrer).hostname : ""; } catch { /* adresse illisible */ }
  envoyer({ v: 1, r: de });
  let gestes = {}; const faits = new Set();
  /** Compte un geste de la page ordinateur. [uneFois] : une seule fois par ouverture. */
  window.compter = (nom, uneFois) => { if (uneFois) { if (faits.has(nom)) return; faits.add(nom); } gestes[nom] = (gestes[nom] || 0) + 1; };
  const vider = () => { if (Object.keys(gestes).length) { envoyer({ g: gestes }); gestes = {}; } };
  addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") vider(); }); addEventListener("pagehide", vider);
})();
