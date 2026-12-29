'use strict';
// Chargé après app.js : remplace vueEquipe, ficheObjectifs et ficheAffaire pour traduire les objectifs en ventes et en biens à rentrer.
/* Objectifs traduits en ventes : un agent touche IN + OUT sur ses moitiés d'apport ; 80 % des biens rentrés se vendent (Martin, 29/12/2026) */
const TAUX_VENDU = 0.8, REVENU_MIN = 50000, REVENU_MAX = 100000;
const honoMoyen = () => { const x = etat.affaires.filter(v => v.hono > 0 && v.statut !== 'annule'); return x.length ? x.reduce((t, v) => t + v.hono, 0) / x.length : 10000; };
const partAgent = () => ((+etat.equipe.taux.inAgent || 0) + (+etat.equipe.taux.out || 0)) / 100;
const millions = v => espace((Math.round(v / 100000) / 10).toLocaleString('fr-BE')) + '\u00a0M€';
const lectureBut = (b, agent) => {
  const t = etat.equipe.taux, nb = Math.round(b / honoMoyen()), biens = Math.ceil(nb / TAUX_VENDU), valeur = t.hono > 0 ? b / (t.hono / 100) : 0, r = b * partAgent();
  const alerte = agent ? r < REVENU_MIN - 0.5 ? ` <b class="u">Moins de ${rond(REVENU_MIN)} pour l'agent</b>` : r > REVENU_MAX + 0.5 ? ` <b class="u">Au-dessus du maximum de ${rond(REVENU_MAX)}</b>` : '' : '';
  return `<small>${agent ? `Environ ${rond(r)} de commissions pour lui. ` : ''}${valeur ? `${millions(valeur)} de ventes, ` : ''}${nb} vente${nb > 1 ? 's' : ''}, ${biens} bien${biens > 1 ? 's' : ''} à rentrer.${alerte}</small>`;
};
const baseBut = () => `Ventes et biens : environ ${rond(honoMoyen())} d'honoraires par vente, ${virgule(etat.equipe.taux.hono)} % du prix, ${Math.round(TAUX_VENDU * 100)} % des biens rentrés vendus.`;
const bornesAgent = () => { const p = partAgent(); return p ? `Pour un agent qui rentre ses biens et trouve ses acquéreurs, ${rond(REVENU_MIN / p)} donnent environ ${rond(REVENU_MIN)} de commissions et ${rond(REVENU_MAX / p)} environ ${rond(REVENU_MAX)}, le maximum.` : ''; };
function vueEquipe() {
  if (!etat.equipe) return '<p class="vide">L\'équipe arrive avec la prochaine mise à jour.</p>';
  if (!anEquipe) anEquipe = anProche();
  const e = etat.equipe, l = etat.affaires.slice().sort(parDate), cours = l.filter(enCours), aVendre = l.filter(v => v.statut === 'vente').sort((a, b) => manque(b).length - manque(a).length || a.bien.localeCompare(b.bien)), props = etat.propositions || [], ech = echeances(), parts = cours.flatMap(partsDe), total = somme(parts), hono = cours.reduce((t, v) => t + v.hono, 0);
  const mois = grouper(parts, x => retard(x.v) ? '0' : x.v.acte ? x.v.acte.slice(0, 7) : '9').sort((a, b) => a[0].localeCompare(b[0]));
  const but = (etat.objectifs || {})[anEquipe] || 0, o = (e.objectifs || {})[anEquipe] || {}, an = l.filter(v => v.statut !== 'annule' && v.statut !== 'vente' && anVente(v) === anEquipe);
  const fait = somme(ventes(true).filter(x => x.date.startsWith(anEquipe))), venir = an.filter(v => !v.facture && enCours(v)).reduce((t, v) => t + v.hono, 0);
  const gens = e.agents.filter(a => !a.parti || parts.some(x => x.qui === a.id)), fixes = Object.values(o).reduce((a, b) => a + b, 0);
  const ligneBut = (id, nom) => { const a = an.reduce((t, v) => t + apport(v, id), 0), b = o[id]; return `<button class="l" data-objectifs><span class="env" style="flex:1"><span><span>${h(nom)}</span><span class="n">${b ? euros(b) : 'à fixer'}</span></span>${b ? jauge(a / b * 100) : ''}<small>${euros(a)} avec les ventes en cours et conclues</small>${b ? lectureBut(b, id !== 'martin') : ''}</span></button>`; };
  return `${props.length ? `<h2>Nouveau dans le Drive</h2><div class="liste">${props.map(ligneProposition).join('')}</div>` : ''}<div class="cols"><section><div class="somme"><b class="n">${euros(total)}</b><span>de commissions à venir pour l'équipe, hors TVA</span></div>
  <div class="duoch"><div><span>Honoraires en cours</span><b class="n">${euros(hono)}</b></div><div><span>Reste à l'agence</span><b class="n">${euros(hono - total)}</b></div></div>
  <h2>Collaborateurs</h2><div class="liste">${gens.map(a => { const x = parts.filter(y => y.qui === a.id); return `<button class="l" data-agent="${h(a.id)}"><span>${h(a.nom)}<small>${x.length ? new Set(x.map(y => y.v.id)).size + (new Set(x.map(y => y.v.id)).size > 1 ? ' ventes en cours' : ' vente en cours') : 'Rien en cours'}</small></span><span class="n">${euros(somme(x))}</span></button>`; }).join('') || '<p class="vide">Personne pour l\'instant.</p>'}</div>
  ${mois.length ? `<h2>Quand les payer</h2><div class="liste">${mois.map(([m, v]) => `<div class="l"><span>${m === '0' ? 'Date d\'acte dépassée' : m === '9' ? 'Date d\'acte à fixer' : maj(nomMois(m))}</span><span class="n">${euros(v)}</span></div>`).join('')}</div><p class="info">D'après la date d'acte. La commission est due quand l'agence a été payée.</p>` : ''}</section>
  <section><h2>Ventes en cours</h2><div class="liste">${cours.map(ligneAffaire).join('') || '<p class="vide">Aucune vente en cours.</p>'}</div><p class="info">Honoraires hors TVA, puis la part des collaborateurs.</p>
  <p><button class="p w" data-affaire="">Ajouter une vente</button></p>
  ${ech.length ? `<h2>Dates à surveiller</h2><div class="liste">${ech.map(ligneEcheance).join('')}</div>` : ''}
  ${l.some(v => v.statut === 'fini' || v.statut === 'annule') ? `<h2>Terminées et annulées</h2><div class="liste">${l.filter(v => v.statut === 'fini' || v.statut === 'annule').reverse().map(ligneAffaire).join('')}</div>` : ''}</section>
  <section><div class="mois" style="margin-top:18px"><button data-anequipe="-1" ${+anEquipe > 2026 ? '' : 'disabled'} aria-label="Année précédente">‹</button><b>Objectifs ${anEquipe}</b><button data-anequipe="1" ${+anEquipe < +anCourant() + 2 ? '' : 'disabled'} aria-label="Année suivante">›</button></div>
  <div class="liste"><button class="l" data-objectifs><span class="env" style="flex:1"><span><span>Agence</span><span class="n">${but ? euros(but) : 'à fixer'}</span></span>${but ? jauge((fait + venir) / but * 100) : ''}<small>${euros(fait)} facturés, ${euros(venir)} en cours${but ? fait + venir < but ? ', à trouver : ' + euros(but - fait - venir) : ', objectif atteint' : ''}</small>${but ? lectureBut(but, false) : ''}</span></button>
  ${gens.filter(a => !a.parti).map(a => ligneBut(a.id, a.nom)).join('')}${ligneBut('martin', PAS_COMPTE)}</div>
  <p class="info">${but && fixes ? (Math.abs(but - fixes) < 0.5 ? 'Les objectifs de chacun font le total de l\'agence.' : `Objectifs de chacun : ${euros(fixes)}, soit ${euros(Math.abs(but - fixes))} de ${fixes < but ? 'moins' : 'plus'} que l'agence.`) + ' ' : ''}Honoraires hors TVA. Chaque vente compte pour moitié à celui qui a rentré le bien, pour moitié à celui qui a trouvé l'acquéreur. ${baseBut()}</p>
  <p><button class="s w" data-objectifs>Fixer les objectifs</button></p><p><button class="s w" data-reglequipe>Collaborateurs et pourcentages</button></p></section>
  ${aVendre.length ? `<section class="tout">${potentiel(aVendre)}<h2>Biens en vente : ${aVendre.length}</h2><div class="liste biens">${aVendre.map(ligneBien).join('')}</div><p class="info">Sans mention, le bien vient du collaborateur. Touche un bien pour indiquer qu'il vient de l'agence. À droite : honoraires possibles, hors TVA.</p></section>` : ''}</div>`;
}
function ficheObjectifs() {
  const o = (etat.equipe.objectifs || {})[anEquipe] || {}, champB = (n, t, v) => `<label>${h(t)} (€)<input name="${n}" inputmode="decimal" value="${v ? virgule(v) : ''}" placeholder="À fixer"></label>`;
  ouvrir('Objectifs ' + anEquipe, `<p class="info" style="margin-top:0">Honoraires hors TVA à apporter dans l'année. Laisse vide ce qui n'est pas encore décidé ensemble. ${bornesAgent()}</p>${champB('agence', 'Agence', (etat.objectifs || {})[anEquipe])}${etat.equipe.agents.filter(a => !a.parti).map(a => champB('g_' + h(a.id), a.nom, o[a.id])).join('')}${champB('g_martin', PAS_COMPTE, o.martin)}<p class="info" id="totalobj"></p><button type="button" class="p w" data-garderobjectifs>Enregistrer</button>`);
  totalObjectifs();
}
function ficheAffaire(id, prop) {
  const t = etat.equipe.taux; let v = id ? etat.affaires.find(x => x.id === id) : { bien: '', statut: 'offre', prix: 0, hono: 0, acte: '', inQui: '', origine: 'agent', inPct: t.inAgent, outQui: '', outPct: t.out, note: '', credit: '', creditDate: '' }; if (!v) return;
  if (prop) v = depuisDrive(prop, v);
  ouvrir(id || prop ? v.bien : 'Nouvelle vente', `${prop ? `<p class="bloc">${NOUVEAU[prop.type]}${prop.date ? ' du ' + jour(prop.date) : ''}, trouvé dans le Drive. Vérifie, complète, puis enregistre.</p><input type="hidden" name="docDate" value="${h(prop.date || '')}"><input type="hidden" name="dossier" value="${h(prop.dossier || '')}">` : ''}${manque(v).length ? `<p class="alerte">À préciser : ${manque(v).join(', ')}.</p>` : ''}<label>Bien<input name="bien" value="${h(v.bien)}" maxlength="60" autocomplete="off" placeholder="Rue et numéro"></label>
  ${choisir('Où en est la vente', 'statut', STATUTS, v.statut)}
  <label>Prix de vente (€)<input name="prix" inputmode="decimal" value="${v.prix ? virgule(v.prix) : ''}"></label><div class="duo"><label>Honoraires (% du prix)<input id="honopct" inputmode="decimal" value="${virgule(v.prix && v.hono ? Math.round(v.hono / v.prix * 10000) / 100 : t.hono)}"></label><label>Honoraires HTVA (€)<input name="hono" inputmode="decimal" value="${v.hono ? virgule(v.hono) : ''}" ${id && !prop ? 'data-main="1"' : ''}></label></div>
  ${id ? '' : `<p class="info" style="margin-top:0">Proposé : ${pc(t.hono)} du prix, minimum ${rond(t.mini)}. À vérifier dans la convention.</p>`}
  <label>Date de l'acte, prévue ou signée<input type="date" name="acte" value="${h(v.acte)}"></label>
  <div class="duo">${choisir('Condition de crédit', 'credit', [['', 'À préciser'], ['non', 'Non'], ['oui', 'Oui, en attente'], ['ok', 'Crédit accordé']], v.credit || '')}<label data-credit>Jusqu'au<input type="date" name="creditDate" value="${h(v.creditDate || '')}"></label></div>
  <h2>Bien rentré (IN)</h2>${choisir('Par qui', 'inQui', quiChoix(v.inQui), v.inQui)}
  <div class="duo" data-part="in">${choisir('Le bien vient', 'origine', [['agent', 'de l\'agent'], ['agence', 'de l\'agence']], v.origine || 'agent')}<label>Sa part (%)<input name="inPct" inputmode="decimal" value="${virgule(v.inQui && v.inQui !== 'martin' ? v.inPct : t[v.origine === 'agence' ? 'inAgence' : 'inAgent'])}"></label></div>
  <h2>Acquéreur trouvé (OUT)</h2>${choisir('Par qui', 'outQui', quiChoix(v.outQui), v.outQui)}
  <div data-part="out"><label>Sa part (%)<input name="outPct" inputmode="decimal" value="${virgule(v.outQui && v.outQui !== 'martin' ? v.outPct : t.out)}"></label></div>
  <div class="liste" id="calcul" style="margin:0 0 14px"></div>
  ${v.factureId ? `<p><button type="button" class="s w" data-facture="${h(v.factureId)}">Facture ${h(v.factureNum)}</button></p>` : `<label class="coche"><input type="checkbox" name="facture" ${v.facture ? 'checked' : ''}><span>La facture au client est faite<small style="display:block">Se coche seule quand la facture arrive dans le Drive</small></span></label>`}
  <label>Remarque<input name="note" value="${h(v.note)}" maxlength="200" autocomplete="off"></label>
  <button type="button" class="p w" data-garderaffaire="${h(id || '')}" data-jeton="${id ? '' : Date.now().toString(36) + Math.random().toString(36).slice(2, 6)}">Enregistrer</button>${prop ? effacer('ignorer', prop.id, 'Ignorer cette proposition') : id ? effacer('oteraffaire', id, 'Supprimer cette vente') : ''}`);
  calculAffaire();
}

// Pourcentage des honoraires : tapé, il fixe les honoraires ; sinon il suit le prix et les honoraires (Martin, 29/12/2026)
document.addEventListener('input', e => {
  const t = e.target, g = t.form, p = $('#honopct'); if (!g || !p || !$('#calcul') || !g.hono || !g.prix) return;
  const prix = nombre(g.prix.value);
  if (t === p) { p.dataset.main = 1; g.hono.dataset.main = 1; if (prix) g.hono.value = virgule(cent(prix * nombre(p.value) / 100)); calculAffaire(); }
  else if (t.name === 'prix' && p.dataset.main) { g.hono.value = prix ? virgule(cent(prix * nombre(p.value) / 100)) : ''; calculAffaire(); }
  else if (t.name === 'prix' || t.name === 'hono') { const x = nombre(g.hono.value); if (prix && x) p.value = virgule(Math.round(x / prix * 10000) / 100); }
});
