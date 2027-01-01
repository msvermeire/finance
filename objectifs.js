'use strict';
// Chargé après app.js : objectifs traduits en commissions, ventes et biens à rentrer ; pourcentage des honoraires dans la fiche d'une vente.
/* Objectifs traduits en ventes : un agent touche IN + OUT sur ses moitiés d'apport ; 80 % des biens rentrés se vendent (Martin, 29/12/2026) */
const TAUX_VENDU = 0.8, REVENU_MIN = 50000, REVENU_MAX = 100000;
const honoMoyen = () => { const x = etat.affaires.filter(v => v.hono > 0 && v.statut !== 'annule'); return x.length ? x.reduce((t, v) => t + v.hono, 0) / x.length : 10000; };
const partAgent = () => ((+etat.equipe.taux.inAgent || 0) + (+etat.equipe.taux.out || 0)) / 100;
const millions = v => espace((Math.round(v / 100000) / 10).toLocaleString('fr-BE')) + '\u00a0M€';
const lectureBut = (b, agent) => {
  const t = etat.equipe.taux, nb = Math.round(b / honoMoyen()), biens = Math.ceil(nb / TAUX_VENDU), valeur = t.hono > 0 ? b / (t.hono / 100) : 0, r = b * partAgent();
  const alerte = agent ? r < REVENU_MIN - 0.5 ? ` <b class="u">Moins de ${rond(REVENU_MIN)} pour l'agent</b>` : r > REVENU_MAX + 0.5 ? ` <b class="u">Au-dessus du maximum de ${rond(REVENU_MAX)}</b>` : '' : '';
  return `<small>${agent ? `Environ ${rond(r)} de commissions. ` : ''}${valeur ? `${millions(valeur)} de ventes, ` : ''}${nb} vente${nb > 1 ? 's' : ''}, ${biens} bien${biens > 1 ? 's' : ''} à rentrer.${alerte}</small>`;
};
const baseBut = () => `Ventes et biens : environ ${rond(honoMoyen())} d'honoraires par vente, ${virgule(etat.equipe.taux.hono)} % du prix, ${Math.round(TAUX_VENDU * 100)} % des biens rentrés vendus.`;
const bornesAgent = () => { const p = partAgent(); return p ? `Pour un agent qui rentre ses biens et trouve ses acquéreurs, ${rond(REVENU_MIN / p)} donnent environ ${rond(REVENU_MIN)} de commissions et ${rond(REVENU_MAX / p)} environ ${rond(REVENU_MAX)}, le maximum.` : ''; };

// Les fonctions d'app.js sont enveloppées : elles tournent telles quelles, puis on ajoute ce qui manque. Une nouvelle version d'app.js garde ainsi ses propres changements.
// Si un repère n'est plus trouvé, l'ajout manque seulement ; rien ne casse.
function envelopper_(nom, apres) {
  const orig = window[nom]; if (typeof orig !== 'function') return;
  window[nom] = function () { const r = orig.apply(this, arguments); try { return apres(r, arguments); } catch (e) { console.warn('objectifs.js, ' + nom + ' : ' + e.message); return r; } };
}
envelopper_('vueObjectifs', html => {
  if (typeof html !== 'string' || !etat.equipe) return html;
  const e = etat.equipe, o = (e.objectifs || {})[anEquipe] || {}, but = (etat.objectifs || {})[anEquipe] || 0;
  const ids = e.agents.filter(x => !x.parti).map(x => x.id).concat(['martin']); let i = 0;
  html = html.replace(/avec les ventes en cours et conclues<\/small>/g, m => { const id = ids[i++], b = o[id]; return m + (b ? lectureBut(b, id !== 'martin') : ''); });
  if (but) html = html.replace(/(<small>[^<]* facturés, [^<]* en cours[^<]*<\/small>)/, (m, x) => x + lectureBut(but, false));
  return html.replace("pour moitié à celui qui a trouvé l'acquéreur.</p>", () => "pour moitié à celui qui a trouvé l'acquéreur. " + baseBut() + '</p>');
});
envelopper_('ficheObjectifs', r => { const x = fiche.querySelector('p.info'); if (x && bornesAgent()) x.append(' ' + bornesAgent()); return r; });
envelopper_('ficheAffaire', (r, args) => {
  const prix = fiche.querySelector('input[name=prix]'), hono = fiche.querySelector('input[name=hono]'); if (!prix || !hono || $('#honopct')) return r;
  const lp = prix.closest('label'), lh = hono.closest('label'), duo = lh && lh.parentElement; if (!lp || !duo || !duo.classList.contains('duo')) return r;
  const v = nombre(prix.value), x = nombre(hono.value), l = document.createElement('label');
  l.textContent = 'Honoraires (% du prix)';
  const p = document.createElement('input'); p.id = 'honopct'; p.inputMode = 'decimal'; p.value = virgule(v && x ? Math.round(x / v * 10000) / 100 : etat.equipe.taux.hono); l.append(p);
  if (lp.parentElement === duo) duo.before(lp); // le prix prend toute la largeur
  duo.prepend(l);
  return r;
});

// Pourcentage des honoraires : tapé, il fixe les honoraires ; sinon il suit le prix et les honoraires (Martin, 29/12/2026)
document.addEventListener('input', e => {
  const t = e.target, g = t.form, p = $('#honopct'); if (!g || !p || !$('#calcul') || !g.hono || !g.prix) return;
  const prix = nombre(g.prix.value);
  if (t === p) { p.dataset.main = 1; g.hono.dataset.main = 1; if (prix) g.hono.value = virgule(cent(prix * nombre(p.value) / 100)); calculAffaire(); }
  else if (t.name === 'prix' && p.dataset.main) { g.hono.value = prix ? virgule(cent(prix * nombre(p.value) / 100)) : ''; calculAffaire(); }
  else if (t.name === 'prix' || t.name === 'hono') { const x = nombre(g.hono.value); if (prix && x) p.value = virgule(Math.round(x / prix * 10000) / 100); }
});
