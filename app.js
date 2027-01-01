'use strict';
const $ = s => document.querySelector(s), vue = $('#vue'), fiche = $('#fiche');
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const TITRES = { budget: 'Budget', couts: 'Coûts', ventes: "Chiffre d'affaires", factures: 'Factures', equipe: 'Équipe' }, CLE = 'finance_synectics_cle', NOM = 'Finance Synectics';
const range = { lire: c => { try { return localStorage.getItem(c); } catch (e) { return null; } }, ecrire: (c, v) => { try { localStorage.setItem(c, v); } catch (e) {} } };
let code = null, cache = 0, cle = null, etat = null, onglet = 'budget', occupe = false;
let mBudget = null, parMois = true, date = null, coutPar = 'poste', filtre = '', ht = true, recherche = '', aVoir = '', limite = 40, sensVu = '';

const h = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const espace = t => t.replace(/[\u202f\u00a0.](?=\d{3})/g, '\u00a0');
const euros = v => espace((Math.round(v * 100) / 100 || 0).toLocaleString('fr-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + '\u00a0€';
const rond = v => espace((Math.round(v) || 0).toLocaleString('fr-BE')) + '\u00a0€';
const champ = v => v == null ? '' : v.toFixed(2).replace('.', ',');
const anCourant = () => etat.aujourdhui.slice(0, 4), moisCourant = () => etat.aujourdhui.slice(0, 7);
const jour = d => d ? (+d.slice(8) === 1 ? '1er' : +d.slice(8)) + ' ' + MOIS[+d.slice(5, 7) - 1] + (d.slice(0, 4) !== anCourant() ? ' ' + d.slice(0, 4) : '') : 'date inconnue';
const nomMois = m => MOIS[+m.slice(5) - 1] + ' ' + m.slice(0, 4);
const enMois = m => 'en ' + nomMois(m);
const maj = t => t.charAt(0).toUpperCase() + t.slice(1);
const moisPlus = (m, n) => { const t = +m.slice(0, 4) * 12 + +m.slice(5) - 1 + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); };
const somme = l => l.reduce((t, x) => t + x.montant, 0);
const grouper = (l, k) => { const s = {}; l.forEach(x => { s[k(x)] = (s[k(x)] || 0) + x.montant; }); return Object.entries(s).sort((a, b) => b[1] - a[1]); };
const simple = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* Connexion : le lien personnel contient « identifiant.clé » */
function lireCode(t) { const m = /([\w-]{30,})\.([0-9a-f]{40})\s*$/.exec(t || ''); return m && { s: m[1], k: m[2] }; }
function memoriser(c) { cle = c; range.ecrire(CLE, JSON.stringify(c)); }
async function appeler(action, d) {
  const r = await fetch('https://script.google.com/macros/s/' + cle.s + '/exec', { method: 'POST', body: JSON.stringify(Object.assign({ k: cle.k, code, action }, d)) });
  const j = await r.json();
  if (j.erreur === 'code') throw Object.assign(new Error('code'), { metier: true, info: j });
  if (j.erreur) throw Object.assign(new Error(j.erreur), { metier: true });
  return j;
}
// Bouton touché : il affiche aussitôt que l'enregistrement est en cours. fond : actualisation en cours, qu'un enregistrement attend
let clique = null, fond = null, attente = false;
const bloquer = v => document.querySelectorAll('dialog button').forEach(b => b.disabled = v);
async function agir(action, d, message) {
  if (attente || (occupe && (action === 'etat' || !fond))) return false;
  const b = action !== 'etat' && clique && clique.isConnected && clique.closest('dialog') ? clique : null, avant = b && b.innerHTML;
  if (b) { b.classList.add('attend'); b.innerHTML = '<i class="tourne">↻</i> Un instant…'; }
  const rendre = () => { if (b) { b.classList.remove('attend'); b.innerHTML = avant; } };
  if (occupe) {
    attente = true; bloquer(true); await fond; attente = false;
    if (!etat || $('#pin')) { rendre(); bloquer(false); return false; }
  }
  const p = envoyer(action, d, message);
  if (action === 'etat') { fond = p; p.then(() => { if (fond === p) fond = null; }); }
  const ok = await p; rendre(); return ok;
}
async function envoyer(action, d, message) {
  occupe = true; $('#roue').textContent = '↻'; $('#roue').className = 'tourne'; bloquer(true);
  try {
    etat = await appeler(action, d); if (d && d.nouveauCode) code = d.nouveauCode; if (etat.sansCode) code = '-';
    if (fiche.open && action !== 'etat') fiche.close();
    if (message) informer(message);
    if (!fiche.open) dessiner();
    return true;
  } catch (e) {
    if (e.message === 'acces') { cle = null; range.ecrire(CLE, ''); connexion("Ce lien n'est plus valable. Il en faut un nouveau."); }
    else if (e.message === 'code') verrouiller(e.info);
    else informer(e.metier ? e.message : 'Pas de connexion. Réessaie dans un instant.');
    return false;
  } finally {
    occupe = false; $('#roue').textContent = 'Actualiser'; $('#roue').className = ''; if (!attente) bloquer(false);
  }
}
let minuterie;
function informer(t) {
  const i = $('#info'); (fiche.open ? fiche : document.body).append(i);
  i.innerHTML = `<span>${h(t)}</span>`; i.hidden = false; clearTimeout(minuterie); minuterie = setTimeout(() => i.hidden = true, 4500);
}

/* Calculs : coûts et ventes, hors TVA ou TVA comprise */
const montantDe = (f, sansTva) => sansTva ? f.ttc - f.tva : f.ttc;
const sansTaux = (v, taux, sansTva) => sansTva ? v / (1 + (taux || 0) / 100) : v;
// Dépense fixe dont le montant change selon le mois : 12 montants pour une année
const prixFixe = (r, m) => r.plan ? (r.an === m.slice(0, 4) ? r.plan[+m.slice(5) - 1] : 0) : r.montant;
const actif = (r, m) => (!r.plan || prixFixe(r, m) > 0) && (!r.debut || m >= r.debut) && (!r.fin || m <= r.fin) && (!(r.mois || []).length || r.mois.includes(+m.slice(5)));
function couts(sansTva) {
  const l = etat.factures.filter(f => f.sens === 'achat' && !f.copie && f.date).map(f => ({ date: f.date, qui: f.qui, poste: f.poste, detail: f.detail, montant: montantDe(f, sansTva), f: f.id }))
    .concat(etat.depenses.map(x => ({ date: x.date, qui: x.lieu || 'Sans commerce', poste: x.poste, detail: x.note, montant: sansTaux(x.montant, x.taux, sansTva), dep: x.id })));
  etat.reguliers.filter(r => r.type === 'fixe').forEach(r => { for (let m = r.debut; m <= moisCourant(); m = moisPlus(m, 1)) if (actif(r, m)) l.push({ date: m + '-01', qui: r.nom, poste: r.nom, montant: sansTaux(prixFixe(r, m), r.taux, sansTva), fixe: r.id }); });
  return l;
}
const ventes = sansTva => etat.factures.filter(f => f.sens === 'vente' && !f.copie && f.date).map(f => ({ date: f.date, qui: f.qui, type: f.type, detail: f.detail, montant: montantDe(f, sansTva), f: f.id }));
const premierMois = () => { const l = etat.factures.filter(f => f.date).map(f => f.date.slice(0, 4)).sort(), n = {}; l.forEach(a => n[a] = (n[a] || 0) + 1); return (l.find(a => n[a] > 10) || anCourant()) + '-01'; };

/* Écrans */
function dessiner() {
  if (!cle) return connexion();
  if (!code) return verrouiller();
  $('#titre').textContent = TITRES[onglet]; $('nav').hidden = $('#actualiser').hidden = false; $('#reglages').hidden = !etat;
  document.querySelectorAll('nav [data-o]').forEach(b => b.setAttribute('aria-selected', b.dataset.o === onglet));
  if (!etat) { vue.innerHTML = '<p class="vide">Chargement des comptes…</p>'; return; }
  vue.innerHTML = { budget: vueBudget, couts: vueCouts, ventes: vueVentes, factures: vueFactures, equipe: vueEquipe }[onglet]();
  vue.classList.toggle('large', onglet === 'equipe');
}
const bouton = (c, v, t, a) => `<button data-${c}="${v}" aria-pressed="${a}">${t}</button>`;
const jauge = (p, trop) => `<span class="jauge"><i class="${trop ? 'trop' : ''}" style="width:${Math.max(0, Math.min(100, p))}%"></i></span>`;
const barres = (l, choisi, attr) => { const max = Math.max(...l.map(x => x[1]), 1); return `<div class="barres">${l.map(([m, v]) => `<button data-${attr}="${m}" class="${m === choisi ? 'a' : ''}" aria-label="${nomMois(m)} : ${rond(v)}"><i style="height:${v > 0 ? Math.max(3, v / max * 88) : 0}px"></i>${MOIS[+m.slice(5) - 1].charAt(0).toUpperCase()}</button>`).join('')}</div>`; };
const douze = an => MOIS.map((x, i) => an + '-' + String(i + 1).padStart(2, '0'));

// Budget : les commissions des agents, trop variables, n'y sont pas ; les frais liés à Martin se comptent ou non (choix gardé sur cet appareil)
const COMMISSIONS = 'Commissions agents', estMartin = r => r.type === 'fixe' && /\bmartin\b|\bpartena\b/i.test(r.nom);
let avecMartin = range.lire('finance_synectics_martin') !== 'non';
const aPlan = (nom, an) => etat.reguliers.some(r => r.type === 'budget' && r.an === an && (!nom || r.nom === nom));
// Budget, toujours hors TVA. Mois passé : ce qui a été dépensé. Mois en cours et suivants : au moins ce qui est prévu.
function budget(m, l) {
  const cour = moisCourant(), reel = Object.fromEntries(grouper(l.filter(x => x.date.startsWith(m) && !x.fixe), x => x.poste)), lignes = [], commissions = reel[COMMISSIONS] || 0;
  delete reel[COMMISSIONS];
  etat.reguliers.forEach(r => {
    if (r.type === 'budget' && r.nom === COMMISSIONS) return;
    if (r.type === 'fixe') { if (actif(r, m)) lignes.push({ id: r.id, nom: r.nom, montant: sansTaux(prixFixe(r, m), r.taux, true), regle: m <= cour ? sansTaux(prixFixe(r, m), r.taux, true) : 0, fixe: true, martin: estMartin(r) }); return; }
    if (r.an ? r.an !== m.slice(0, 4) : aPlan(r.nom, m.slice(0, 4))) return; // le budget d'une année remplace l'enveloppe habituelle
    const regle = reel[r.nom] || 0; delete reel[r.nom];
    if (r.plan) { const prevu = r.plan[+m.slice(5) - 1]; if (prevu || regle) lignes.push({ id: r.id, nom: r.nom, montant: m < cour ? regle : Math.max(prevu, regle), regle, prevu, plan: true }); return; }
    if (m < cour) { if (regle) lignes.push({ id: r.id, nom: r.nom, montant: regle, regle, prevu: r.montant, annuel: r.annuel }); return; }
    let prevu = r.montant, anDepense = 0;
    if (r.annuel) { // ce qui reste de l'année, réparti sur les mois restants
      const an = m.slice(0, 4), debut = an === cour.slice(0, 4) ? cour : an + '-01', avant = somme(l.filter(x => x.poste === r.nom && !x.fixe && x.date.startsWith(an) && x.date.slice(0, 7) < debut));
      anDepense = somme(l.filter(x => x.poste === r.nom && !x.fixe && x.date.startsWith(an)));
      const enCours = an === cour.slice(0, 4) ? Math.max(0, anDepense - avant) : 0, part = Math.max(0, r.montant - avant) / (13 - +debut.slice(5));
      prevu = m === debut || +debut.slice(5) === 12 ? part : Math.max(0, r.montant - avant - Math.max(part, enCours)) / (12 - +debut.slice(5));
    }
    lignes.push({ id: r.id, nom: r.nom, montant: Math.max(prevu, regle), regle, prevu, annuel: r.annuel && r.montant, anDepense, an: m.slice(0, 4) });
  });
  Object.entries(reel).forEach(([nom, v]) => lignes.push({ nom, montant: v, regle: v, libre: true }));
  lignes.sort((a, b) => b.montant - a.montant);
  const compte = lignes.filter(x => avecMartin || !x.martin);
  return { mois: m, lignes, commissions, societe: somme(lignes.filter(x => !x.martin)), martin: somme(lignes.filter(x => x.martin)),
    prevu: compte.reduce((t, x) => t + (x.fixe ? x.montant : x.prevu || 0), 0), total: somme(compte), regle: compte.reduce((t, x) => t + x.regle, 0) };
}
// Année qui a un budget : le prévu face au dépensé, pour le mois et pour les mois terminés
function comparaison(b, l) {
  const an = b.mois.slice(0, 4), cour = moisCourant(); if (!aPlan('', an)) return '';
  const tous = douze(an).map(m => budget(m, l)), faits = tous.filter(x => x.mois < cour), t = (x, k) => x.reduce((s, y) => s + y[k], 0), ecart = t(faits, 'prevu') - t(faits, 'regle');
  return `<div class="duoch"><div><span>Prévu ce mois</span><b class="n">${euros(b.prevu)}</b></div><div><span>Dépensé ce mois</span><b class="n ${b.regle - b.prevu > 0.5 ? 'moins' : ''}">${euros(b.regle)}</b></div></div>
  <p class="info">Budget ${an} : ${euros(t(tous, 'prevu'))} pour l'année.${faits.length ? ` De janvier à la fin ${/^[ao]/.test(MOIS[faits.length - 1]) ? 'd\'' : 'de '}${MOIS[faits.length - 1]} : ${euros(t(faits, 'regle'))} dépensés pour ${euros(t(faits, 'prevu'))} prévus, soit ${euros(Math.abs(ecart))} de ${ecart < 0 ? 'trop' : 'moins'}.` : ''}</p>`;
}
function vueBudget() {
  const cour = moisCourant(), l = couts(true), min = premierMois(), max = moisPlus(cour, 12); if (!mBudget) mBudget = cour;
  const an = mBudget.slice(0, 4), b = budget(mBudget, l), annee = douze(an).filter(m => m >= min && m <= max).map(m => [m, budget(m, l).total]);
  const finis = annee.filter(x => x[0] < cour), base = finis.length ? finis : annee;
  const ligne = x => {
    if (x.fixe) return `<button class="l" data-regulier="${h(x.id)}"><span>${h(x.nom)}<small>Dépense fixe</small></span><span class="n">${euros(x.montant)}</span></button>`;
    if (x.libre) return `<button class="l" data-detail="${h(x.nom)}"><span>${h(x.nom)}</span><span class="n">${euros(x.montant)}</span></button>`;
    if (x.plan) return `<button class="l" data-regulier="${h(x.id)}"><span class="env" style="flex:1"><span><span>${h(x.nom)}</span><span class="n">${euros(x.montant)}</span></span>${jauge(x.prevu ? x.regle / x.prevu * 100 : 100, x.regle - x.prevu > 0.004)}<small class="${x.regle - x.prevu > 0.004 ? 'u' : ''}">${euros(x.regle)} dépensés, ${x.prevu ? euros(x.prevu) + ' prévus' : 'rien de prévu'}</small></span></button>`;
    const a = mBudget >= cour && x.annuel, ref = a || x.prevu, fait = a ? x.anDepense : x.regle, reste = ref - fait, passeAn = mBudget < cour && x.annuel;
    return `<button class="l" data-regulier="${h(x.id)}"><span class="env" style="flex:1"><span><span>${h(x.nom)}</span><span class="n">${euros(x.montant)}</span></span>${passeAn ? '<small>Enveloppe annuelle</small>' : jauge(fait / ref * 100, reste < 0)}${passeAn ? '' : `<small class="${reste < -0.004 ? 'u' : ''}">${reste < -0.004 ? (a ? x.an + ' : ' : '') + 'dépassé de ' + euros(-reste) : `${a ? x.an + ' : ' : ''}${euros(fait)} dépensés, reste ${euros(reste)}`}</small>`}</span></button>`;
  };
  return `<div class="mois"><button data-mb="-1" ${mBudget > min ? '' : 'disabled'} aria-label="Mois précédent">‹</button><b>${maj(nomMois(mBudget))}</b><button data-mb="1" ${mBudget < max ? '' : 'disabled'} aria-label="Mois suivant">›</button></div>
  <div class="somme"><b class="n">${euros(b.total)}</b><span>${avecMartin ? '' : 'Sans Martin : '}${mBudget < cour ? 'dépensés, hors TVA' : mBudget > cour ? 'à prévoir, hors TVA' : b.total - b.regle > 0.5 ? `prévus hors TVA, dont ${euros(b.regle)} déjà dépensés` : 'dépensés jusqu\'ici, hors TVA'}</span></div>
  ${comparaison(b, l)}${barres(annee, mBudget, 'allermois')}
  <p class="moyenne">En moyenne <b class="n">${rond(base.reduce((t, x) => t + x[1], 0) / base.length)}</b> par mois en ${an}${finis.length && finis.length < 12 ? `, sur ${finis.length} mois ${finis.length > 1 ? 'terminés' : 'terminé'}` : ''}</p>
  <h2>Société, sans Martin : ${euros(b.societe)}</h2><div class="liste">${b.lignes.filter(x => !x.martin).map(ligne).join('') || '<p class="vide">Rien ce mois-ci.</p>'}</div>
  <p class="info">Sans les commissions des agents${b.commissions ? ` (${euros(b.commissions)} ce mois-ci)` : ''}. Elles restent dans Coûts et dans le résultat.</p>
  <h2>Lié à Martin : ${euros(b.martin)}</h2><div class="liste"><label class="inter"><span>Compter dans le budget<small>${avecMartin ? 'Compris dans les totaux du haut' : 'Pas compté dans les totaux du haut'}</small></span><input type="checkbox" role="switch" id="martin" ${avecMartin ? 'checked' : ''}></label><div${avecMartin ? '' : ' style="opacity:.5"'}>${b.lignes.filter(x => x.martin).map(ligne).join('') || '<p class="vide">Rien ce mois-ci.</p>'}</div></div>
  ${mBudget !== cour ? '<p><button class="s w" data-allermois="' + cour + '">Revenir à ce mois-ci</button></p>' : ''}<p><button class="s w" data-ajouter>Ajouter une dépense fixe</button></p><p><button class="s w" data-enveloppe>Ajouter une enveloppe</button></p>`;
}

/* Période et TVA, communes aux coûts et aux ventes */
// Ventes en cours pas encore facturées : comptées au mois de l'acte ; sans date sûre, seulement dans l'année
const prevues = () => (etat.affaires || []).filter(v => enCours(v) && !v.facture).map(v => ({ v, an: anVente(v), mois: v.acte && !retard(v) ? v.acte.slice(0, 7) : '', montant: v.hono * (ht ? 1 : 1.21) }));
const finVentes = () => prevues().map(x => x.an).concat(Object.keys(etat.objectifs || {}), anCourant()).sort().pop() + '-12';
function commandes(avenir) {
  const auj = etat.aujourdhui.slice(0, parMois ? 7 : 4), fin = avenir ? finVentes().slice(0, auj.length) : auj; if (!date || date.length !== auj.length || date > fin) date = auj;
  return `<div class="bascule">${bouton('duree', 'mois', 'Par mois', parMois)}${bouton('duree', 'an', 'Par an', !parMois)}</div>
  <div class="mois"><button data-recule="-1" ${date > premierMois().slice(0, auj.length) ? '' : 'disabled'} aria-label="Période précédente">‹</button><b>${parMois ? maj(nomMois(date)) : date}</b><button data-recule="1" ${date >= fin ? 'disabled' : ''} aria-label="Période suivante">›</button></div>`;
}
const choixTva = () => `<div class="bascule petit">${bouton('tva', 'ht', 'Hors TVA', ht)}${bouton('tva', 'ttc', 'TVA comprise', !ht)}</div>`;
const periode = () => parMois ? enMois(date) : 'en ' + date;
const unite = () => ht ? 'hors TVA' : 'TVA comprise';
const lignesCle = (l, attr) => { const max = l.length ? Math.max(l[0][1], 1) : 1; return `<div class="liste">${l.map(([n, v]) => `<button class="l" data-${attr}="${h(n)}"><span class="env" style="flex:1"><span><span>${h(n)}</span><span class="n">${euros(v)}</span></span>${jauge(v / max * 100)}</span></button>`).join('')}</div>`; };

function listeCouts() {
  const q = simple(filtre), l = couts(ht).filter(x => x.date.startsWith(date) && simple(x.qui + ' ' + x.poste + ' ' + (x.detail || '')).includes(q)), g = grouper(l, x => x[coutPar]);
  return `<div class="somme"><b class="n">${euros(somme(l))}</b><span>${periode()}, ${unite()}${q ? ', pour cette recherche' : ''}</span></div>${g.length ? lignesCle(g, 'cout') : '<p class="vide">Aucun coût sur cette période.</p>'}
  <p class="astuce">Touche une ligne pour voir l'année mois par mois. Les factures comptent à leur date.</p>`;
}
function vueCouts() {
  return `<div class="bascule">${bouton('par', 'poste', 'Par poste', coutPar === 'poste')}${bouton('par', 'qui', 'Par fournisseur', coutPar === 'qui')}</div>${commandes()}${choixTva()}
  <input type="search" id="filtrer" placeholder="Filtrer un poste ou un fournisseur" aria-label="Filtrer un poste ou un fournisseur" value="${h(filtre)}" style="margin:8px 0 4px"><div id="couts">${listeCouts()}</div>`;
}
const ligneMontant = (x, titre, sous) => `<button type="button" class="l" ${x.f ? `data-facture="${h(x.f)}"` : x.dep ? `data-depense="${h(x.dep)}"` : `data-regulier="${h(x.fixe)}"`}><span>${h(titre)}<small>${h(sous)}</small></span><span class="n">${euros(x.montant)}</span></button>`;
function ficheAnnee(titre, l, an, unMois) {
  const m = douze(an).map(y => somme(l.filter(x => x.date.startsWith(y)))), t = m.reduce((a, b) => a + b, 0), max = Math.max(...m, 1), nb = an === anCourant() ? +etat.aujourdhui.slice(5, 7) : 12;
  const d = l.filter(x => x.date.startsWith(unMois || an)).sort((a, b) => b.date.localeCompare(a.date));
  ouvrir(titre, `<div class="somme"><b class="n">${euros(t)}</b><span>en ${an}, soit ${euros(t / nb)} par mois en moyenne</span></div>
  <div class="barres p12" role="img" aria-label="${m.map((v, i) => MOIS[i] + ' ' + rond(v)).join(', ')}">${m.map((v, i) => `<div><i style="height:${v > 0 ? Math.max(3, v / max * 84) : 0}px"></i>${MOIS[i].charAt(0).toUpperCase()}</div>`).join('')}</div>
  <h2>${unMois ? maj(nomMois(unMois)) + ' : ' + euros(somme(d)) : 'Détail de ' + an}</h2><div class="liste">${d.map(x => ligneMontant(x, x.qui, (x.fixe ? maj(nomMois(x.date.slice(0, 7))) : jour(x.date)) + (x.detail ? ', ' + x.detail : ''))).join('') || '<p class="vide">Rien sur cette période.</p>'}</div>`);
}

function vueVentes() {
  const cmd = commandes(true), futur = date > etat.aujourdhui.slice(0, date.length), v = ventes(ht), c = couts(ht), l = v.filter(x => x.date.startsWith(date)), ca = somme(l), cout = somme(c.filter(x => x.date.startsWith(date))), an = date.slice(0, 4), res = ca - cout;
  const sansLoyer = !etat.reguliers.some(r => r.type === 'fixe' && r.debut <= (parMois ? date : date + '-12'));
  const but = (etat.objectifs || {})[an], fait = but ? somme(ventes(true).filter(x => x.date.startsWith(an))) : 0, venir = prevues().filter(x => x.an === an).reduce((t, x) => t + x.v.hono, 0);
  const objectif = but ? `<div class="liste" style="margin-bottom:14px"><div class="l"><span class="env" style="flex:1"><span><span>Objectif ${an}</span><span class="n">${euros(but)}</span></span>${jauge((fait + venir) / but * 100)}<small>${euros(fait)} facturés${venir ? ', ' + euros(venir) + ' prévus' : ''}, ${fait + venir < but ? 'à trouver : ' + euros(but - fait - venir) : 'objectif atteint'} (hors TVA)</small></span></div></div>` : '';
  const pAn = prevues().filter(x => x.an === an), p = parMois ? pAn.filter(x => x.mois === date) : pAn, sansDate = pAn.filter(x => !x.mois), attendu = somme(p);
  const present = date === etat.aujourdhui.slice(0, date.length), dues = etat.suivi ? ouvertes() : [], tard = dues.filter(f => attentePaiement(f).retard).length, cours = etat.affaires.filter(enCours).sort(parDate), seules = dues.filter(f => f.type === 'Vente' && !affaireDe(f)).sort(parAttente);
  const encaisser = present && dues.length ? `<div class="liste" style="margin-bottom:14px"><button class="l" data-ouvertes><span>À encaisser<small class="${tard ? 'u' : ''}">${dues.length} facture${dues.length > 1 ? 's' : ''}${tard ? `, dont ${tard} en retard` : ''}</small></span><span class="n">${euros(dues.reduce((t, f) => t + f.reste, 0))}<small style="font-weight:400">TVA comprise</small></span></button></div>` : '';
  const suivi = etat.suivi && present && cours.length + seules.length ? `<h2>Suivi des ventes</h2><div class="liste">${seules.map(ligneVenteFacturee).join('')}${cours.map(ligneAffaire).join('')}</div><p class="info">Honoraires hors TVA. Touche une vente pour changer ses dates.</p>` : '';
  return `${cmd}${choixTva()}<div class="somme"><b class="n">${euros(futur ? attendu : ca)}</b><span>${futur ? 'prévus' : 'vendus'} ${periode()}, ${unite()}</span></div>
  ${futur ? '' : `<div class="duoch"><div><span>Coûts</span><b class="n">${euros(cout)}</b></div><div><span>Résultat</span><b class="n ${res < 0 ? 'moins' : ''}">${euros(res)}</b></div></div>`}
  ${barres(douze(an).map(m => [m, somme(v.filter(x => x.date.startsWith(m))) + somme(pAn.filter(x => x.mois === m))]), parMois ? date : '', 'vmois')}
  ${encaisser}${objectif}${suivi ? (p.length ? `<p class="info">Encore prévus ${periode()} : ${euros(attendu)}, ${unite()}.</p>` : '') + suivi : p.length ? `<h2>Ventes prévues : ${euros(attendu)}</h2><div class="liste">${p.map(x => ligneAffaire(x.v)).join('')}</div>` : ''}
  ${sansDate.length ? `<p class="info">${euros(somme(sansDate))} sans date d'acte sûre (${sansDate.map(x => h(x.v.bien)).join(', ')}) : ${parMois ? 'comptés dans l\'année, pas dans un mois' : 'comptés dans l\'année, pas dans les barres'}.</p>` : ''}
  ${futur ? `<p class="info">Honoraires des ventes en cours, pas encore facturés. Les coûts prévus sont dans Budget.</p>` : ''}
  ${futur ? '' : `<p class="info">Le résultat ne compte que ce qui est dans l'appli. ${etat.reguliers.some(r => r.type === 'fixe' && r.an === an) ? 'Salaires, charges, assurances, amortissements et impôt de ' + an + ' viennent de la banque et de la comptabilité. De petits frais sans facture dans le Drive manquent encore' : aPlan('', an) ? 'L\'impôt des sociétés et la TVA à payer manquent, comme les assurances que tu n\'as pas notées avec « + »' : 'Salaires, leasings, impôts et TVA à payer sans facture dans le Drive manquent'} : le vrai résultat est plus bas.${sansLoyer ? ' Le loyer n\'est pas compté pour cette période.' : ''}</p>
  <h2>Par type</h2>${l.length ? lignesCle(grouper(l, x => x.type), 'type') : '<div class="liste"><p class="vide">Aucune vente sur cette période.</p></div>'}`}
  ${l.length ? `<h2>Factures clients</h2><div class="liste">${l.sort((a, b) => b.date.localeCompare(a.date)).map(x => ligneMontant(x, x.qui, jour(x.date) + (x.montant < 0 ? ', note de crédit' : '') + (x.detail ? ', ' + x.detail : ''))).join('')}</div>` : ''}`;
}

/* Factures */
const MOTS_TVA = { lue: 'Lue dans la facture', main: 'Corrigée à la main', habituelle: 'Taux habituel de ce fournisseur', attente: 'Provisoire, la facture n\'est pas encore lue', estimee: 'Estimée à 21 %' };
function lignesFactures() {
  const q = simple(recherche), tout = etat.factures.map(f => ({ f, date: f.date, t: f.qui + ' ' + f.detail + ' ' + (f.num || '') + ' ' + (f.poste || f.type) + ' ' + euros(Math.abs(f.ttc)) }))
    .concat(etat.depenses.map(d => ({ d, date: d.date, t: d.lieu + ' ' + d.poste + ' ' + d.note + ' ' + euros(d.montant) })));
  const l = tout.filter(x => (!sensVu || (x.f ? x.f.sens : 'achat') === sensVu) && simple(x.t).replace(/\u00a0/g, ' ').includes(q) && (!aVoir || (x.f && (aVoir === 'du' ? x.f.reste > 0.004 : x.f.aVerifier.length)))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return (l.length ? '<div class="liste">' + l.slice(0, limite).map(({ f, d }) => f ? `<button class="l ${f.copie ? 'fait' : ''}" data-facture="${h(f.id)}"><span>${h(f.qui)}<small>${jour(f.date)}, ${f.sens === 'vente' ? 'client' : h(f.poste)}${f.credit ? ', note de crédit' : ''}</small>${f.copie ? '<small class="u">En double, pas comptée</small>' : f.aVerifier.length ? `<small class="u">${h(maj(f.aVerifier.join(', ')))}</small>` : ''}${f.reste > 0.004 ? `<small class="${attentePaiement(f).retard ? 'u' : ''}">${f.recu ? 'Reste ' + euros(f.reste) : 'Pas payée'}</small>` : ''}</span><span class="n">${euros(f.ttc)}</span></button>`
    : `<button class="l" data-depense="${h(d.id)}"><span>${h(d.lieu || d.poste)}<small>${jour(d.date)}, dépense notée${doublon(d) ? '' : d.note ? ', ' + h(d.note) : ''}</small>${doublon(d) ? '<small class="u">Peut-être aussi en facture</small>' : ''}</span><span class="n">${euros(d.montant)}</span></button>`).join('') + '</div>' : '<p class="vide">Rien trouvé.</p>')
    + (l.length > limite ? '<p><button class="s w" data-plus>Voir les suivantes</button></p>' : '');
}
// Une dépense notée avec « + » dont la facture est arrivée ensuite : même montant, à 10 jours près
const doublon = d => etat.factures.find(f => f.sens === 'achat' && !f.credit && !f.copie && f.date && Math.abs(f.ttc - d.montant) < 0.005 && Math.abs(Date.parse(f.date) - Date.parse(d.date)) <= 864e6);
function vueFactures() {
  const der = s => (etat.factures.find(f => f.sens === s && f.date) || {}).date, n = etat.factures.filter(f => f.aVerifier.length && (!sensVu || f.sens === sensVu)).length, du = sensVu === 'achat' ? 0 : ouvertes().length; if ((aVoir === '1' && !n) || (aVoir === 'du' && !du)) aVoir = '';
  return `<div class="duoch" style="margin-top:12px"><div><span>Dernier fournisseur</span><b>${jour(der('achat'))}</b></div><div><span>Dernier client</span><b>${jour(der('vente'))}</b></div></div>
  ${etat.aLire ? `<p class="info">Lecture de la TVA en cours : encore ${etat.aLire} facture${etat.aLire > 1 ? 's' : ''}. En attendant, leur TVA est provisoire.</p>` : ''}
  <div class="bascule">${bouton('sens', '', 'Tout', !sensVu)}${bouton('sens', 'achat', 'Fournisseurs', sensVu === 'achat')}${bouton('sens', 'vente', 'Clients', sensVu === 'vente')}</div>
  ${n || du ? `<div class="bascule petit">${bouton('avoir', '', 'Toutes', !aVoir)}${n ? bouton('avoir', '1', 'À vérifier (' + n + ')', aVoir === '1') : ''}${du ? bouton('avoir', 'du', 'Pas payées (' + du + ')', aVoir === 'du') : ''}</div>` : ''}
  <input type="search" id="chercher" placeholder="Chercher un nom, un numéro, un montant…" aria-label="Chercher dans les factures" value="${h(recherche)}" style="margin:0 0 14px"><div id="lignes">${lignesFactures()}</div>`;
}

/* Équipe : ventes en cours, commissions à venir, objectifs. Noms, biens et taux viennent du moteur. */
const STATUTS = [['vente', 'En vente'], ['offre', 'Sous offre'], ['compromis', 'Compromis signé'], ['acte', 'Acte signé'], ['fini', 'Terminée, commissions payées'], ['annule', 'Annulée']], PAS_COMPTE = 'Martin';
let anEquipe = null;
const enCours = v => ['offre', 'compromis', 'acte'].includes(v.statut), attendActe = v => v.statut === 'offre' || v.statut === 'compromis';
// Ce qu'il reste à préciser pour connaître la répartition
const manque = v => [!v.inQui ? 'qui a rentré le bien' : '', enCours(v) && !v.outQui ? 'qui a trouvé l\'acquéreur' : ''].filter(Boolean);
const nomAgent = id => id === 'martin' ? PAS_COMPTE : (etat.equipe.agents.find(a => a.id === id) || {}).nom || 'Pas encore connu';
const prenom = id => nomAgent(id).split(' ')[0];
const cent = v => Math.round(v * 100) / 100, pc = v => String(v).replace('.', ',') + '\u00a0%';
// Ce qui revient à chacun sur une vente
const partsDe = v => [['in', v.inQui, v.inPct], ['out', v.outQui, v.outPct]].filter(x => x[1] && x[1] !== 'martin' && x[2]).map(x => ({ role: x[0], qui: x[1], pct: x[2], montant: cent(v.hono * x[2] / 100), v }));
// Pour les objectifs : les honoraires se partagent en deux moitiés, bien rentré et acquéreur trouvé
const apport = (v, id) => (v.inQui === id ? v.hono / 2 : 0) + (v.outQui === id ? v.hono / 2 : 0);
const anProche = () => moisPlus(moisCourant(), 3).slice(0, 4), anVente = v => v.acte && !retard(v) ? v.acte.slice(0, 4) : anProche(); // sans date d'acte : environ trois mois
const retard = v => v.acte && v.acte < etat.aujourdhui && attendActe(v), creditRetard = v => attendActe(v) && v.credit === 'oui' && v.creditDate && v.creditDate < etat.aujourdhui;
const creditRefuse = v => attendActe(v) && (v.credit === 'refus' || v.credit === 'nonrefus');
const motCredit = v => v.credit === 'refus' ? 'Crédit refusé, avec condition de crédit' + (v.creditDate ? ' jusqu\'au ' + jour(v.creditDate) : '') : v.credit === 'nonrefus' ? 'Crédit refusé, sans condition de crédit' : v.credit === 'non' ? 'Sans condition de crédit' : v.credit === 'ok' ? 'Crédit accordé' : v.credit === 'oui' ? 'Condition de crédit' + (v.creditDate ? ' jusqu\'au ' + jour(v.creditDate) : ', date à fixer') : 'Condition de crédit à préciser';
// Sans mention, le bien vient du collaborateur ; seul un bien de l'agence est signalé
const deAgence = v => v.inQui && v.inQui !== 'martin' && v.origine === 'agence';
const quiFait = v => v.inQui === v.outQui && v.inQui ? `${prenom(v.inQui)}, bien${deAgence(v) ? ' de l\'agence' : ''} et acquéreur` : `Bien${deAgence(v) ? ' de l\'agence' : ''} : ${v.inQui ? prenom(v.inQui) : '?'}, acquéreur : ${v.outQui ? prenom(v.outQui) : '?'}`;
const ligneAffaire = v => `<button type="button" class="l suivi" data-affaire="${h(v.id)}"><span>${h(v.bien)}<small>${STATUTS.find(x => x[0] === v.statut)[1]}${v.acte ? etat.suivi ? '' : ', acte le ' + jour(v.acte) : enCours(v) ? ', date d\'acte à fixer' : ''}</small>${enCours(v) && !v.outQui && !v.inQui ? '' : `<small>${h(quiFait(v))}</small>`}${enCours(v) && v.facture ? `<small class="ok"><b>Facturé${v.factureNum ? ' : ' + h(v.factureNum) : ''}${v.reste === 0 ? ', payé : commission à verser' : ''}</b></small>` : aFacturer(v) ? '<small class="u">À facturer</small>' : ''}${retard(v) ? '<small class="u">Date d\'acte dépassée</small>' : ''}${creditRetard(v) ? '<small class="u">Crédit : date dépassée, accordé ou refusé ?</small>' : ''}${creditRefuse(v) ? `<small class="u">${motCredit(v)}</small>` : ''}${enCours(v) && manque(v).length ? `<small class="u">À préciser : ${manque(v).join(', ')}</small>` : ''}</span><span class="n" style="text-align:right">${euros(v.hono)}<small style="font-weight:400">dont ${euros(partsDe(v).reduce((t, x) => t + x.montant, 0))}</small></span>${etat.suivi && v.statut !== 'vente' ? etapesAffaire(v) : ''}</button>`;
// Celui qui s'occupe des visites : sans autre choix, celui qui a rentré le bien
const suiviPar = v => v.suivi || v.inQui || '';
const ligneBien = v => `<button type="button" class="l" data-affaire="${h(v.id)}"><span>${h(v.bien)}<small>${v.prix ? rond(v.prix) : 'Prix à préciser'}${v.inQui ? ', rentré par ' + h(prenom(v.inQui)) + (v.inQui === 'martin' ? '' : ' (' + pc(v.inPct) + ')') : ''}</small>${v.suivi && v.suivi !== v.inQui ? `<small><b>Visites : ${h(prenom(v.suivi))}</b></small>` : ''}${v.mandat ? `<small>Mandat signé le ${jour(v.mandat)}</small>` : '<small class="u">Pas de convention signée dans le Drive</small>'}${deAgence(v) ? '<small class="ok"><b>Bien de l\'agence</b></small>' : ''}${manque(v).length ? `<small class="u">À préciser : ${manque(v).join(', ')}</small>` : ''}</span><span class="n">${v.hono ? rond(v.hono) : '?'}</span></button>`;
const NOUVEAU = { dossier: 'Nouveau dossier en vente', offre: 'Offre signée', compromis: 'Compromis signé' };
const ligneProposition = x => `<button type="button" class="l" data-proposition="${h(x.id)}"><span>${h(x.vente ? etat.affaires.find(v => v.id === x.vente).bien : x.bien)}<small>${NOUVEAU[x.type]}${x.date ? ' du ' + jour(x.date) : ''}${x.prix ? ', ' + rond(x.prix) : ''}</small></span><span class="lien">Vérifier</span></button>`;
// Dates à surveiller, la plus proche en premier
const echeances = () => etat.affaires.filter(attendActe).flatMap(v => [v.credit === 'oui' && { v, d: v.creditDate, t: 'Condition de crédit' }, { v, d: v.acte, t: v.statut === 'offre' ? 'Acte, date estimée' : 'Acte au plus tard' }]).filter(Boolean).sort((a, b) => (a.d || '9').localeCompare(b.d || '9'));
const ligneEcheance = x => { const n = x.d ? Math.round((Date.parse(x.d) - Date.parse(etat.aujourdhui)) / 864e5) : 0; return `<button type="button" class="l" data-affaire="${h(x.v.id)}"><span>${h(x.v.bien)}<small>${x.t}</small></span><span style="text-align:right">${x.d ? jour(x.d) : 'À fixer'}<small class="${n < 0 ? 'u' : ''}">${!x.d ? '' : n < 0 ? 'dépassé de ' + -n + (n < -1 ? ' jours' : ' jour') : n ? 'dans ' + n + (n > 1 ? ' jours' : ' jour') : 'aujourd\'hui'}</small></span></button>`; };
// Rappel : facture à préparer quand l'acte est signé, ou prévu dans les 15 jours
const aFacturer = v => !v.facture && (v.statut === 'acte' || (v.statut === 'compromis' && v.acte && Date.parse(v.acte) - Date.parse(etat.aujourdhui) <= 15 * 864e5));
/* Suivi d'une vente : compromis, acte, facture, paiement. Les dates viennent de la vente ou, si elle n'est pas dans l'équipe, de la facture. */
const ouvertes = () => etat.factures.filter(f => f.reste > 0.004);
const affaireDe = f => (etat.affaires || []).find(v => v.factureId === f.id), datesDe = f => { const v = affaireDe(f) || f; return { offre: v.offre, compromis: v.compromis, acte: v.acte }; };
const depuisJours = d => Math.round((Date.parse(etat.aujourdhui) - Date.parse(d)) / 864e5), jours = n => n + (n > 1 ? ' jours' : ' jour');
const court = d => d.slice(8) + '/' + d.slice(5, 7) + (d.slice(0, 4) === anCourant() ? '' : '/' + d.slice(2, 4));
// Une vente se paie à l'acte ; les autres factures, dans les 30 jours
function attentePaiement(f) {
  const a = f.type === 'Vente' ? datesDe(f).acte : '', n = Math.max(depuisJours(a || f.date), a ? -1e4 : 0), partie = f.recu ? euros(f.recu) + ' reçus sur ' + euros(f.ttc) + ', ' : '';
  if (a && n < 0) return { t: maj(partie + 'acte prévu le ' + jour(a)), retard: false, n };
  return { t: maj(partie + (a ? 'acte prévu le ' + jour(a) + ', il y a ' + jours(n) : n ? 'facture d\'il y a ' + jours(n) : 'facture d\'aujourd\'hui')), retard: n > (a ? 7 : 30), n };
}
const etapes = l => `<span class="etapes">${l.map(([t, fait, d, u]) => `<i class="${fait ? 'f' : u ? 'u' : ''}"><b>${t}</b>${d || (fait ? 'oui' : '…')}</i>`).join('')}</span>`;
// Délai entre l'offre et le compromis ; au-delà de deux mois sans compromis, il est signalé
const delais = (v, annule) => { if (!v.offre) return ''; const n = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), debut = v.mandat && v.mandat <= v.offre ? `<small>${jours(n(v.mandat, v.offre))} entre le mandat et l'offre</small>` : ''; if (v.compromis) return `${debut}<small>${jours(n(v.offre, v.compromis))} entre l'offre et le compromis${v.acte ? ', puis ' + jours(n(v.compromis, v.acte)) + ' jusqu\'à l\'acte' : ''}</small>`; if (annule) return debut + '<small>Pas de compromis</small>'; const x = depuisJours(v.offre); return `${debut}<small class="${x > 60 ? 'u' : ''}">Offre signée il y a ${jours(x)}, pas encore de compromis</small>`; };
const etapesAffaire = v => { const f = v.factureId && etat.factures.find(x => x.id === v.factureId), acte = v.statut === 'acte' || v.statut === 'fini'; return etapes([['Mandat', !!v.mandat, v.mandat ? court(v.mandat) : 'date ?'], ['Offre', !!v.offre || (v.statut !== 'vente' && v.statut !== 'annule'), v.offre ? court(v.offre) : ''], ['Compromis', v.statut !== 'annule' ? v.statut !== 'offre' && v.statut !== 'vente' : !!v.compromis, v.compromis ? court(v.compromis) : ''], ['Acte', acte, v.acte ? court(v.acte) : '', retard(v)], ['Facture', v.facture, f ? court(f.date) : ''], ['Payée', v.facture && v.reste === 0, f && f.recuLe && !f.reste ? court(f.recuLe) : '', f && f.reste > 0 && attentePaiement(f).retard]]); };
const etapesFacture = f => etapes([['Offre', !!f.offre, f.offre ? court(f.offre) : ''], ['Compromis', !!f.compromis, f.compromis ? court(f.compromis) : ''], ['Acte', !f.reste, f.acte ? court(f.acte) : ''], ['Facture', true, court(f.date)], ['Payée', !f.reste, '', attentePaiement(f).retard]]);
const ligneOuverte = f => { const a = attentePaiement(f); return `<button type="button" class="l" data-facture="${h(f.id)}"><span>${h(f.qui)}<small>${h((f.num || '') + (f.detail ? ', ' + f.detail : ''))}</small><small class="${a.retard ? 'u' : ''}">${h(a.t)}</small></span><span class="n">${euros(f.reste)}</span></button>`; };
const ligneVenteFacturee = f => `<button type="button" class="l suivi" data-facture="${h(f.id)}"><span>${h(f.detail.replace(/^Vente\s+/i, '') || f.qui)}<small>${h(f.qui)}</small>${delais(f)}</span><span class="n" style="text-align:right">${euros(f.ttc - f.tva)}</span>${etapesFacture(f)}</button>`;
const parAttente = (a, b) => attentePaiement(b).n - attentePaiement(a).n;
function ficheOuvertes() {
  const l = ouvertes().sort(parAttente), t = l.reduce((x, f) => x + f.reste, 0), tard = l.filter(f => attentePaiement(f).retard), autres = l.filter(f => !tard.includes(f));
  ouvrir('À encaisser', `<div class="somme"><b class="n">${euros(t)}</b><span>à recevoir des clients, TVA comprise</span></div>${tard.length ? `<h2>En retard</h2><div class="liste">${tard.map(ligneOuverte).join('')}</div>` : ''}${autres.length ? `<h2>À venir</h2><div class="liste">${autres.map(ligneOuverte).join('')}</div>` : ''}${l.length ? '' : '<p class="vide">Tout est payé.</p>'}<p class="info">En retard : plus de 7 jours après l'acte pour une vente, plus de 30 jours après la facture pour le reste. Touche une facture pour noter le paiement.</p>`);
}
const parDate = (a, b) => (a.acte || '9').localeCompare(b.acte || '9');
// Potentiel des biens en vente : part IN connue ; la part OUT dépend de qui trouvera l'acquéreur
function potentiel(l) {
  const lignes = etat.equipe.agents.map(a => [a.id, a.nom]).concat([['martin', PAS_COMPTE], ['', 'À préciser']]).map(([id, nom]) => { const b = l.filter(v => v.inQui === id); return { id, nom, n: b.length, hono: b.reduce((t, v) => t + v.hono, 0), part: b.reduce((t, v) => t + (id && id !== 'martin' ? cent(v.hono * v.inPct / 100) : 0), 0) }; }).filter(x => x.n);
  const hono = l.reduce((t, v) => t + v.hono, 0), part = lignes.reduce((t, x) => t + x.part, 0), out = etat.equipe.taux.out, sans = l.filter(v => !v.hono).length, inconnus = l.some(v => !v.inQui);
  return `<h2>Potentiel des biens en vente</h2><div class="liste"><table class="tab"><thead><tr><th>Rentré par</th><th>Biens</th><th>Honoraires</th><th>Sa part IN</th></tr></thead><tbody>
  ${lignes.map(x => `<tr${x.id && x.id !== 'martin' ? ` data-agent="${h(x.id)}"` : ''}><td>${h(x.nom)}</td><td class="n">${x.n}</td><td class="n">${rond(x.hono)}</td><td class="n">${x.id === 'martin' ? 'pas compté' : x.id ? rond(x.part) : '?'}</td></tr>`).join('')}
  <tr class="t"><td>Total</td><td class="n">${l.length}</td><td class="n">${rond(hono)}</td><td class="n">${rond(part)}</td></tr></tbody></table>
  <div class="l"><span><b>Potentiel agence</b><small>Parts IN déduites, si tu trouves les acquéreurs</small></span><span class="n">${rond(hono - part)}</span></div>
  <div class="l"><span><b>Potentiel agence, au minimum</b><small>Si un collaborateur trouve chaque acquéreur (OUT ${pc(out)})</small></span><span class="n">${rond(hono - part - hono * out / 100)}</span></div></div>
  <p class="info">Hors TVA, si tout se vend au prix affiché. Pas compté dans les totaux du haut.${sans ? ` ${sans} bien${sans > 1 ? 's' : ''} sans prix : pas encore dans le calcul.` : ''}${inconnus ? ' La part de celui qui a rentré les biens « À préciser » n\'est pas déduite.' : ''}</p>`;
}
// Estimations : combien deviennent des mandats, et qui relancer. Du formulaire de l'agence, complété par les PDF du Drive.
let anEstim = '', quiEstim = '';
const conv = (m, n) => n ? pc(Math.round(m / n * 100)) : '…', aRelancer = x => x.e === 'ouvert' && x.r && x.r <= etat.aujourdhui;
const parRelance = (a, b) => b.d.localeCompare(a.d), delaiMandat = x => Math.max(0, Math.round((Date.parse(x.md) - Date.parse(x.d)) / 864e5));
const ligneEstim = x => `<button type="button" class="l" data-estim="${h(x.k)}"><span>${h(x.b || 'Adresse à préciser')}<small>${[x.n, x.a ? prenom(x.a) : 'agent à préciser'].filter(Boolean).map(h).join(', ')}${x.p ? ', ' + rond(x.p) : ''}</small>${x.e === 'mandat' ? `<small class="ok"><b>${x.md ? 'Mandat le ' + jour(x.md) : 'Mandat obtenu'}</b></small>` : x.e === 'perdu' ? `<small>${h(x.ra || 'Sans suite')}</small>` : x.e === 'ouvert' ? `<small class="${aRelancer(x) ? 'u' : ''}">${x.c ? 'Relancé le ' + jour(x.c) : 'Aucune relance notée'}${x.r && !aRelancer(x) ? ', prochaine le ' + jour(x.r) : ''}</small>` : ''}${x.no ? `<small>${h(x.no)}</small>` : ''}</span><span style="text-align:right;white-space:nowrap">${jour(x.d)}</span></button>`;
function tableEstim(l, titre, cle) {
  const lignes = cle.map(([id, nom, f]) => { const y = l.filter(f); return [nom, y.length, y.filter(x => x.e === 'mandat').length]; }).filter(x => x[1]);
  return `<table class="tab"><thead><tr><th>${titre}</th><th>Estimations</th><th>Dont signées</th><th>Taux</th></tr></thead><tbody>${lignes.concat([['Total', l.length, l.filter(x => x.e === 'mandat').length]]).map((x, i) => `<tr${i === lignes.length ? ' class="t"' : ''}><td>${h(x[0])}</td><td class="n">${x[1]}</td><td class="n">${x[2]}</td><td class="n">${conv(x[2], x[1])}</td></tr>`).join('')}</tbody></table>`;
}
const gensEstim = () => etat.equipe.agents.map(a => [a.id, a.nom, x => x.a === a.id]).concat([['martin', PAS_COMPTE, x => x.a === 'martin'], ['', 'À préciser', x => !x.a]]);
function ficheEstimations(vue) {
  const tout = etat.estimations, ans = [...new Set(tout.map(x => x.d.slice(0, 4)))].sort().reverse(); if (vue !== undefined) { anEstim = vue; quiEstim = ''; }
  const base = tout.filter(x => (!quiEstim || x.a === quiEstim) && (anEstim === 'relance' || x.d.startsWith(anEstim))), md = base.filter(x => x.e === 'mandat' && x.md).map(delaiMandat).sort((a, b) => a - b), gagnes = base.filter(x => x.e === 'mandat'), voir = (t, l, u) => l.length ? `<h2>${t} : ${l.length}</h2><div class="liste">${l.map(ligneEstim).join('')}</div>` : '';
  const relance = base.filter(aRelancer).sort(parRelance), suite = base.filter(x => x.e === 'ouvert' && !aRelancer(x)).sort((a, b) => (a.r || '9').localeCompare(b.r || '9')), qui = etat.equipe.agents.filter(a => tout.some(x => x.a === a.id)).map(a => [a.id, a.nom.split(' ')[0]]).concat(tout.some(x => x.a === 'martin') ? [['martin', PAS_COMPTE]] : []);
  const corps = anEstim === 'relance' ? `<div class="somme"><b class="n">${relance.length}</b><span>propriétaires à relancer maintenant</span></div>` : `<div class="somme"><b class="n">${conv(gagnes.length, base.length)}</b><span>${gagnes.length} mandat${gagnes.length > 1 ? 's' : ''} sur ${base.length} estimation${base.length > 1 ? 's' : ''}</span></div>${md.length ? `<p class="info">Délai jusqu'au mandat, quand la date est connue (${md.length}) : ${md.length > 1 ? `la moitié en ${jours(md[Math.floor((md.length - 1) / 2)])} ou moins, le plus long en ${jours(md[md.length - 1])}` : jours(md[0])}.</p>` : ''}${anEstim || quiEstim ? '' : `<div class="liste">${tableEstim(base, 'Année', ans.map(a => [a, a, x => x.d.startsWith(a)]))}</div>`}`;
  ouvrir('Estimations', `<div class="bascule petit">${[['relance', 'À relancer'], ['', 'Toutes']].concat(ans.slice(0, 2).map(a => [a, a])).map(([v, t]) => `<button type="button" data-anestim="${v}" aria-pressed="${v === anEstim}">${t}</button>`).join('')}</div><div class="bascule petit">${[['', 'Équipe']].concat(qui).map(([v, t]) => `<button type="button" data-quiestim="${v}" aria-pressed="${v === quiEstim}">${h(t)}</button>`).join('')}</div>${corps}
  ${anEstim === 'relance' ? '' : voir('À relancer maintenant', relance)}${anEstim === 'relance' ? (relance.length ? `<div class="liste">${relance.map(ligneEstim).join('')}</div>` : '<p class="vide">Personne à relancer aujourd\'hui.</p>') : ''}${voir('À relancer plus tard', suite)}${anEstim === 'relance' ? '' : voir('Mandats obtenus', gagnes) + voir('Sans suite', base.filter(x => x.e === 'perdu')) + voir('Plus de 18 mois', base.filter(x => x.e === 'ancien'))}
  <p class="info">Relances proposées 7 jours, 1, 3, 6, 12 et 18 mois après la visite. Tu peux choisir une autre date dans chaque fiche.</p>`);
}
function ficheEstim(k) {
  const x = etat.estimations.find(y => y.k === k); if (!x) return; const n = depuisJours(x.d);
  ouvrir(x.b || 'Estimation', `<div class="liste">${[['Visite', jour(x.d) + (n > 0 ? ', il y a ' + (n > 60 ? Math.round(n / 30.4) + ' mois' : jours(n)) : '')], ['Propriétaire', x.n], ['Type', [x.y, x.g].filter(Boolean).join(', ')], ['Prix de présentation', x.p ? rond(x.p) : ''], ['Dernière relance', x.c ? jour(x.c) : 'aucune notée'], ['Mandat', x.md ? jour(x.md) : '']].filter(y => y[1]).map(y => `<div class="l"><span>${y[0]}</span><span style="text-align:right">${h(y[1])}</span></div>`).join('')}</div>
  ${x.av ? `<p class="alerte">Un mandat du ${jour(x.av)} existe déjà à cette adresse. Autre lot ou même bien ?</p>` : ''}
  <div class="duo" style="margin-top:14px">${x.t ? `<a class="s w bouton" href="tel:${h(x.t)}">Appeler</a>` : ''}${x.u ? `<a class="s w bouton" href="https://drive.google.com/open?id=${h(x.u)}" target="_blank" rel="noopener">Voir l'estimation</a>` : ''}</div>
  ${x.e === 'ouvert' || x.e === 'ancien' ? `<p><button type="button" class="p w" data-contact="${h(k)}">Relancé aujourd'hui</button></p>` : ''}
  <h2>Suivi</h2>${choisir('Où en est-on', 'etat', [['', 'En attente'], ['mandat', 'Mandat obtenu'], ['perdu', 'Sans suite']], x.e === 'mandat' || x.e === 'perdu' ? x.e : '')}
  <div data-sietat="">${`<label>Prochaine relance<input type="date" name="relance" value="${h(x.r || '')}"></label>`}</div><div data-sietat="perdu">${choisir('Raison', 'raison', [['', 'Pas précisée'], ['Vend avec une autre agence', 'Vend avec une autre agence'], ['Vend seul', 'Vend seul'], ['Ne vend plus', 'Ne vend plus'], ['Pas d\'accord sur le prix', 'Pas d\'accord sur le prix'], ['Pas de réponse', 'Pas de réponse']], x.ra || '')}</div>
  ${x.a ? '' : choisir('Agent', 'agent', [['', 'À préciser']].concat(etat.equipe.agents.map(a => [a.id, a.nom]), [['martin', PAS_COMPTE]]), '')}
  <label>Remarque<input name="note" value="${h(x.no)}" maxlength="300" autocomplete="off"></label><button type="button" class="p w" data-garderestim="${h(k)}">Enregistrer</button>`); siEtat();
}
const siEtat = () => { const e = fiche.querySelector('[name=etat]'); if (e) fiche.querySelectorAll('[data-sietat]').forEach(x => { x.hidden = x.dataset.sietat !== e.value; }); };
// Conventions de vente signées (mandats), d'après les noms de fichiers du Drive. Celles de Martin comptent aussi.
const mandatDe = v => (etat.mandats || []).find(x => x.v === v.id);
const ligneMandat = x => `<div class="l"><span>${h(x.b)}<small>${x.a ? h(nomAgent(x.a)) + (x.ai ? ' (d\'après l\'estimation)' : '') : 'Agent à préciser'}${x.r ? ', bien retiré' : ''}</small></span><span style="text-align:right;white-space:nowrap">${x.d ? jour(x.d) : '<small class="u">Date à préciser</small>'}</span></div>`;
// Onglets : l'année, puis l'agent avec son nombre de mandats
let anMandats = null, quiMandats = '*';
function ficheMandats() {
  const tous = etat.mandats.filter(x => x.d), sans = etat.mandats.filter(x => !x.d), ans = [...new Set(tous.map(x => x.d.slice(0, 4)))].sort().reverse(); if (!ans.includes(anMandats)) anMandats = ans[0] || anCourant();
  const l = tous.filter(x => x.d.startsWith(anMandats)), de = id => id === '*' ? l : l.filter(x => (x.a || '') === id);
  const gens = [['*', 'Tous']].concat(etat.equipe.agents.filter(a => !a.parti || de(a.id).length).map(a => [a.id, a.nom.split(' ')[0]]), [['martin', PAS_COMPTE]], de('').length ? [['', 'À préciser']] : []); if (!gens.some(x => x[0] === quiMandats)) quiMandats = '*';
  const v = de(quiMandats), t = douze(anMandats).map(m => v.filter(x => x.d.startsWith(m)).length), max = Math.max(...douze(anMandats).map(m => l.filter(x => x.d.startsWith(m)).length), 1), mois = [...new Set(v.map(x => x.d.slice(0, 7)))].sort().reverse();
  ouvrir('Mandats signés', `<div class="bascule petit">${ans.map(a => `<button type="button" data-anmandats="${a}" aria-pressed="${a === anMandats}">${a}</button>`).join('')}</div>
  <div class="bascule compte">${gens.map(([id, nom]) => `<button type="button" data-quimandats="${h(id)}" aria-pressed="${id === quiMandats}"><b class="n">${de(id).length}</b>${h(nom)}</button>`).join('')}</div>
  <div class="barres p12" role="img" aria-label="${t.map((n, i) => MOIS[i] + ' ' + n).join(', ')}">${t.map((n, i) => `<div>${n || ''}<i style="height:${n / max * 66}px"></i>${MOIS[i].charAt(0).toUpperCase()}</div>`).join('')}</div>
  ${sans.length && quiMandats === '*' ? `<h2>Date à préciser</h2><div class="liste">${sans.map(ligneMandat).join('')}</div>` : ''}${mois.map(m => { const y = v.filter(x => x.d.startsWith(m)); return `<h2>${maj(nomMois(m))} : ${y.length}</h2><div class="liste">${y.map(ligneMandat).join('')}</div>`; }).join('') || '<p class="vide">Aucun mandat signé cette année-là.</p>'}<p class="info">Conventions de vente signées. La date et l'agent viennent du nom du fichier.</p>`);
}
// Tout ce qui demande une action, le plus pressé en premier. Chaque ligne ouvre la fiche concernée.
function aFaire() {
  const r = [], x = (n, attr, t, d, u) => r.push({ n, attr, t, d, u }), l = etat.affaires, vente = v => `data-affaire="${h(v.id)}"`, nb = n => n > 1 ? 's' : '';
  const tard = etat.suivi ? ouvertes().filter(f => attentePaiement(f).retard) : []; if (tard.length) x(0, 'data-ouvertes', `${tard.length} facture${nb(tard.length)} en retard de paiement`, euros(tard.reduce((t, f) => t + f.reste, 0)) + ' à recevoir', 1);
  l.filter(attendActe).forEach(v => {
    const j = v.acte ? -depuisJours(v.acte) : null;
    if (retard(v)) x(1, vente(v), v.bien, 'Date d\'acte dépassée', 1); else if (j !== null && j <= 31) x(4, vente(v), v.bien, `Acte ${v.statut === 'offre' ? 'prévu' : 'au plus tard'} le ${jour(v.acte)}${j ? ', dans ' + jours(j) : ', aujourd\'hui'}`);
    if (creditRefuse(v)) x(1, vente(v), v.bien, 'Crédit refusé : vente à annuler, ou honoraires à réclamer ?', 1);
    if (creditRetard(v)) x(1, vente(v), v.bien, 'Crédit : date dépassée, accordé ou refusé ?', 1); else if (v.credit === 'oui' && !v.creditDate) x(5, vente(v), v.bien, 'Date de la condition de crédit à fixer');
    if (v.offre && !v.compromis && v.statut === 'offre' && depuisJours(v.offre) > 60) x(2, vente(v), v.bien, `Offre signée il y a ${jours(depuisJours(v.offre))}, pas de compromis`, 1);
  });
  l.filter(v => v.statut === 'vente' && !v.mandat).forEach(v => x(2, vente(v), v.bien, 'Convention de vente à faire signer' + (suiviPar(v) ? ' (' + prenom(suiviPar(v)) + ')' : ''), 1));
  l.filter(v => enCours(v) && aFacturer(v)).forEach(v => x(3, vente(v), v.bien, 'Facture à préparer', 1));
  (etat.propositions || []).forEach(y => x(3, `data-proposition="${h(y.id)}"`, y.vente ? l.find(v => v.id === y.vente).bien : y.bien, `${NOUVEAU[y.type]}${y.date ? ' du ' + jour(y.date) : ''}${y.prix ? ', ' + rond(y.prix) : ''} : à vérifier`));
  const e = (etat.estimations || []).filter(aRelancer).length; if (e) x(4, 'data-estimations="relance"', `Relancer ${e} propriétaire${nb(e)}`, 'Estimations sans réponse notée');
  l.filter(v => (v.statut === 'vente' || enCours(v)) && manque(v).length).forEach(v => x(6, vente(v), v.bien, 'À préciser : ' + manque(v).join(', ')));
  // Un bien n'apparaît qu'une fois, avec tout ce qui le concerne
  return r.sort((a, b) => a.n - b.n).reduce((l, y) => { const z = l.find(k => k.attr === y.attr); if (z) { z.d += '. ' + y.d; z.u = z.u || y.u; } else l.push(y); return l; }, []);
}
const ligneFaire = x => `<button type="button" class="l" ${x.attr}><span>${h(x.t)}<small class="${x.u ? 'u' : ''}">${h(x.d)}</small></span><span class="lien" aria-hidden="true">›</span></button>`;
// Estimations et mandats signés par trimestre, par agent
let anTrim = null;
const trim = d => Math.ceil(+d.slice(5, 7) / 3), sesEstim = (id, an) => etat.estimations.filter(x => x.d.startsWith(an) && (id === null || (x.a || '') === id)), sesMandats = (id, an) => (etat.mandats || []).filter(x => x.d.startsWith(an) && (id === null || (x.a || '') === id));
const cellule = (a, b) => `<td class="n">${a || b ? `${a}<i>/</i><b>${b}</b>` : '–'}</td>`;
const ligneTrim = (id, nom, an) => { const e = sesEstim(id, an), m = sesMandats(id, an); return `<td>${h(nom)}</td>${[1, 2, 3, 4].map(q => cellule(e.filter(x => trim(x.d) === q).length, m.filter(x => trim(x.d) === q).length)).join('')}${cellule(e.length, m.length)}`; };
function blocTrimestres() {
  if (!etat.estimations || !etat.mandats) return '';
  const ans = [...new Set(etat.estimations.concat(etat.mandats).map(x => x.d.slice(0, 4)))].filter(a => a >= '2025').concat(anCourant()).sort(), der = ans[ans.length - 1];
  if (!anTrim) anTrim = etat.aujourdhui.slice(5, 7) === '01' ? String(+der - 1) : der; // en janvier, l'année qui vient de finir
  const gens = etat.equipe.agents.filter(a => !a.parti || sesEstim(a.id, anTrim).length + sesMandats(a.id, anTrim).length).map(a => [a.id, a.nom.split(' ')[0]]).concat([['martin', PAS_COMPTE]], sesEstim('', anTrim).length + sesMandats('', anTrim).length ? [['', 'À préciser']] : []);
  return `<div class="mois titre" style="margin-top:4px"><button data-antrim="-1" ${anTrim > ans[0] ? '' : 'disabled'} aria-label="Année précédente">‹</button><b>Estimations et mandats ${anTrim}</b><button data-antrim="1" ${anTrim < der ? '' : 'disabled'} aria-label="Année suivante">›</button></div>
  <div class="liste"><table class="tab trim"><thead><tr><th>Agent</th><th>T1</th><th>T2</th><th>T3</th><th>T4</th><th>Année</th></tr></thead><tbody>${gens.map(([id, nom]) => `<tr${id ? ` data-chacun="${h(id)}"` : ''}>${ligneTrim(id, nom, anTrim)}</tr>`).join('')}<tr class="t">${ligneTrim(null, 'Total', anTrim)}</tr></tbody></table></div>
  <p class="info">Estimations<b> / mandats signés</b>. Touche un nom pour le détail. Seules les conventions signées avec Viabilis comptent.</p>`;
}
// Détail d'une personne : ses estimations et ses mandats de l'année choisie
function ficheChacun(id) {
  const e = sesEstim(id, anTrim), m = sesMandats(id, anTrim), g = e.filter(x => x.e === 'mandat').length, rel = e.filter(aRelancer);
  ouvrir(nomAgent(id) + ', ' + anTrim, `<div class="duoch"><div><span>Estimations</span><b class="n">${e.length}</b></div><div><span>Mandats signés</span><b class="n">${m.length}</b></div></div>
  ${e.length ? `<p class="info">${g} de ses ${e.length} estimations ${g > 1 ? 'sont devenues' : 'est devenue'} un mandat (${conv(g, e.length)}). Ses autres mandats n'ont pas d'estimation retrouvée.</p>` : ''}${id !== 'martin' ? `<p><button type="button" class="s w" data-agent="${h(id)}">Ses ventes et commissions</button></p>` : ''}
  ${m.length ? `<h2>Mandats signés : ${m.length}</h2><div class="liste">${m.map(ligneMandat).join('')}</div>` : ''}${rel.length ? `<h2>À relancer : ${rel.length}</h2><div class="liste">${rel.sort(parRelance).map(ligneEstim).join('')}</div>` : ''}${e.length > rel.length ? `<h2>Autres estimations : ${e.length - rel.length}</h2><div class="liste">${e.filter(x => !rel.includes(x)).map(ligneEstim).join('')}</div>` : ''}`);
}
const partsEnCours = () => etat.affaires.filter(enCours).flatMap(partsDe);
function ficheCommissions() {
  const parts = partsEnCours(), mois = grouper(parts, x => retard(x.v) ? '0' : x.v.acte ? x.v.acte.slice(0, 7) : '9').sort((a, b) => a[0].localeCompare(b[0]));
  ouvrir('Commissions à payer', `<div class="somme"><b class="n">${euros(somme(parts))}</b><span>à venir pour l'équipe, hors TVA</span></div>${mois.map(([m, v]) => `<h2>${m === '0' ? 'Date d\'acte dépassée' : m === '9' ? 'Date d\'acte à fixer' : maj(nomMois(m))} : ${euros(v)}</h2><div class="liste">${parts.filter(x => (retard(x.v) ? '0' : x.v.acte ? x.v.acte.slice(0, 7) : '9') === m).map(x => `<button type="button" class="l" data-affaire="${h(x.v.id)}"><span>${h(nomAgent(x.qui))}<small>${h(x.v.bien)}, ${x.role === 'in' ? 'bien rentré' : 'acquéreur trouvé'} (${pc(x.pct)})</small></span><span class="n">${euros(x.montant)}</span></button>`).join('')}</div>`).join('') || '<p class="vide">Rien à venir.</p>'}<p class="info">D'après la date d'acte. La commission est due quand l'agence a été payée.</p>`);
}
// Biens vendus (suivis ici, ou connus seulement par leur facture) et biens annulés ou retirés, depuis l'année passée
const finiesDe = () => { const an = String(+anCourant() - 1), l = etat.affaires, suivis = l.filter(v => v.statut === 'fini'), factures = etat.factures.filter(f => f.sens === 'vente' && f.type === 'Vente' && !f.credit && !f.copie && f.date >= an && !affaireDe(f)); return { suivis, factures, annules: l.filter(v => v.statut === 'annule'), retires: (etat.mandats || []).filter(x => x.r && !x.v) }; };
const ligneVendu = f => `<button type="button" class="l" data-facture="${h(f.id)}"><span>${h(f.detail.replace(/^Vente\s+/i, '') || f.qui)}<small>${h(f.qui)}</small><small>${f.acte ? 'Acte le ' + jour(f.acte) : 'Facture du ' + jour(f.date)}${f.reste > 0.004 ? ', pas encore payée' : ''}</small></span><span class="n">${euros(f.ttc - f.tva)}</span></button>`;
function ficheFinies() {
  const x = finiesDe(), bloc = (t, l) => l.length ? `<h2>${t} : ${l.length}</h2><div class="liste">${l.join('')}</div>` : '';
  ouvrir('Biens vendus et retirés', `${bloc('Vendus, suivis dans l\'appli', x.suivis.sort(parDate).reverse().map(ligneAffaire))}${bloc('Vendus avant ce suivi', x.factures.sort((a, b) => b.date.localeCompare(a.date)).map(ligneVendu))}${bloc('Annulés', x.annules.map(ligneAffaire))}${bloc('Mandats retirés', x.retires.map(ligneMandat))}
  <p class="info">Touche un bien pour changer ses infos. Ceux vendus avant ce suivi n'ont que leur facture et leurs dates. Honoraires hors TVA.</p>`);
}
// Objectifs d'une année, avec ce que les ventes en cours apportent déjà (objectifs.js complète ce texte)
function vueObjectifs() {
  if (!anEquipe) anEquipe = anProche();
  const e = etat.equipe, l = etat.affaires, but = (etat.objectifs || {})[anEquipe] || 0, o = (e.objectifs || {})[anEquipe] || {}, an = l.filter(v => v.statut !== 'annule' && v.statut !== 'vente' && anVente(v) === anEquipe), fixes = Object.values(o).reduce((a, b) => a + b, 0);
  const fait = somme(ventes(true).filter(x => x.date.startsWith(anEquipe))), venir = an.filter(v => !v.facture && enCours(v)).reduce((t, v) => t + v.hono, 0);
  const ligneBut = (id, nom) => { const a = an.reduce((t, v) => t + apport(v, id), 0), b = o[id]; return `<button type="button" class="l" data-objectifs><span class="env" style="flex:1"><span><span>${h(nom)}</span><span class="n">${b ? euros(b) : 'à fixer'}</span></span>${b ? jauge(a / b * 100) : ''}<small>${euros(a)} avec les ventes en cours et conclues</small></span></button>`; };
  return `<div class="mois"><button type="button" data-anequipe="-1" ${+anEquipe > 2026 ? '' : 'disabled'} aria-label="Année précédente">‹</button><b>${anEquipe}</b><button type="button" data-anequipe="1" ${+anEquipe < +anCourant() + 2 ? '' : 'disabled'} aria-label="Année suivante">›</button></div>
  <div class="liste"><button type="button" class="l" data-objectifs><span class="env" style="flex:1"><span><span>Agence</span><span class="n">${but ? euros(but) : 'à fixer'}</span></span>${but ? jauge((fait + venir) / but * 100) : ''}<small>${euros(fait)} facturés, ${euros(venir)} en cours${but ? fait + venir < but ? ', à trouver : ' + euros(but - fait - venir) : ', objectif atteint' : ''}</small></span></button>
  ${e.agents.filter(a => !a.parti).map(a => ligneBut(a.id, a.nom)).join('')}${ligneBut('martin', PAS_COMPTE)}</div>
  <p class="info">${but && fixes ? (Math.abs(but - fixes) < 0.5 ? 'Les objectifs de chacun font le total de l\'agence.' : `Objectifs de chacun : ${euros(fixes)}, soit ${euros(Math.abs(but - fixes))} de ${fixes < but ? 'moins' : 'plus'} que l'agence.`) + ' ' : ''}Honoraires hors TVA. Chaque vente compte pour moitié à celui qui a rentré le bien, pour moitié à celui qui a trouvé l'acquéreur.</p>
  <p><button type="button" class="s w" data-objectifs>Fixer les objectifs</button></p>`;
}
const ficheVoirObjectifs = () => ouvrir('Objectifs', vueObjectifs());
// Biens en vente, par personne qui s'occupe des visites
let quiBiens = '*';
function ongletsBiens(l) {
  const n = id => l.filter(v => suiviPar(v) === id).length, gens = [['*', 'Tous', l.length]].concat(etat.equipe.agents.filter(a => !a.parti || n(a.id)).map(a => [a.id, a.nom.split(' ')[0], n(a.id)]), [['martin', PAS_COMPTE, n('martin')]], n('') ? [['', 'À préciser', n('')]] : []); if (!gens.some(x => x[0] === quiBiens)) quiBiens = '*';
  return `<div class="bascule compte">${gens.map(x => `<button type="button" data-quibiens="${h(x[0])}" aria-pressed="${x[0] === quiBiens}"><b class="n">${x[2]}</b>${h(x[1])}</button>`).join('')}</div>`;
}
function vueEquipe() {
  if (!etat.equipe) return '<p class="vide">L\'équipe arrive avec la prochaine mise à jour.</p>';
  if (!anEquipe) anEquipe = anProche();
  const e = etat.equipe, l = etat.affaires.slice().sort(parDate), cours = l.filter(enCours), aVendre = l.filter(v => v.statut === 'vente').sort((a, b) => manque(b).length - manque(a).length || a.bien.localeCompare(b.bien)), ech = echeances(), parts = cours.flatMap(partsDe), total = somme(parts), hono = cours.reduce((t, v) => t + v.hono, 0), faire = aFaire();
  const gens = e.agents.filter(a => !a.parti || parts.some(x => x.qui === a.id)), x = finiesDe(), finies = x.suivis.length + x.factures.length + x.annules.length + x.retires.length, but = (etat.objectifs || {})[anEquipe] || 0, estim = etat.estimations || [];
  const voir = (attr, t, d, n) => `<button type="button" class="l" ${attr}><span>${t}${d ? `<small>${d}</small>` : ''}</span><span class="n">${n || '›'}</span></button>`;
  return `<div class="cols"><section><h2 style="margin-top:12px">À faire</h2><div class="liste">${faire.map(ligneFaire).join('') || '<p class="vide">Rien ne presse.</p>'}</div>
  <div class="duoch" style="margin-top:18px"><div><span>Honoraires en cours</span><b class="n">${euros(hono)}</b></div><div><span>Reste à l'agence</span><b class="n">${euros(hono - total)}</b></div></div>
  <h2>Collaborateurs</h2><div class="liste">${gens.map(a => { const x = parts.filter(y => y.qui === a.id), n = new Set(x.map(y => y.v.id)).size; return `<button class="l" data-agent="${h(a.id)}"><span>${h(a.nom)}<small>${n ? n + (n > 1 ? ' ventes en cours' : ' vente en cours') : 'Rien en cours'}</small></span><span class="n">${euros(somme(x))}</span></button>`; }).join('') || '<p class="vide">Personne pour l\'instant.</p>'}</div><p class="info">Commissions à venir, hors TVA.</p></section>
  <section><h2 style="margin-top:12px">Ventes en cours</h2><div class="liste">${cours.map(ligneAffaire).join('') || '<p class="vide">Aucune vente en cours.</p>'}</div><p class="info">Honoraires hors TVA, puis la part des collaborateurs.</p>
  <p><button class="p w" data-affaire="">Ajouter une vente</button></p>${finies ? `<p><button class="s w" data-finies>Biens vendus et retirés (${finies})</button></p>` : ''}</section>
  <section>${blocTrimestres()}
  ${ech.length ? `<h2>Dates à surveiller</h2><div class="liste">${ech.map(ligneEcheance).join('')}</div>` : ''}
  <h2>Voir aussi</h2><div class="liste">${etat.estimations ? voir('data-estimations=""', 'Estimations', 'Taux de conversion, délais, relances', estim.length) : ''}${etat.mandats ? voir('data-mandats', 'Mandats signés', 'Par mois, avec la date') : ''}${voir('data-commissions', 'Commissions à payer', 'Mois par mois', euros(total))}${voir('data-voirobjectifs', 'Objectifs ' + anEquipe, but ? 'Agence et chacun' : 'À fixer', but ? rond(but) : '')}${voir('data-reglequipe', 'Collaborateurs et pourcentages', '')}</div></section>
  ${aVendre.length ? `<section class="tout">${potentiel(aVendre)}<h2>Biens en vente : qui s'en occupe</h2>${ongletsBiens(aVendre)}<div class="liste biens">${aVendre.filter(v => quiBiens === '*' || suiviPar(v) === quiBiens).map(ligneBien).join('')}</div><p class="info">Sans mention, le bien vient du collaborateur. Touche un bien pour indiquer qu'il vient de l'agence. À droite : honoraires possibles, hors TVA.</p></section>` : ''}</div>`;
}
const quiChoix = v => [['', 'Pas encore connu'], ['martin', PAS_COMPTE + ' (pas compté)']].concat(etat.equipe.agents.filter(a => !a.parti || a.id === v).map(a => [a.id, a.nom]));
const choisir = (t, n, l, v) => `<label>${t}<select name="${n}">${l.map(([c, y]) => `<option value="${h(c)}" ${c === v ? 'selected' : ''}>${h(y)}</option>`).join('')}</select></label>`;
const nombre = s => +String(s).replace(/[\s€%]/g, '').replace(',', '.') || 0, virgule = v => String(v).replace('.', ',');
function ficheAffaire(id, prop) {
  const t = etat.equipe.taux; let v = id ? etat.affaires.find(x => x.id === id) : { bien: '', statut: 'offre', prix: 0, hono: 0, acte: '', inQui: '', origine: 'agent', inPct: t.inAgent, outQui: '', outPct: t.out, note: '', credit: '', creditDate: '' }; if (!v) return;
  if (prop) v = depuisDrive(prop, v);
  ouvrir(id || prop ? v.bien : 'Nouvelle vente', `${prop ? `<p class="bloc">${NOUVEAU[prop.type]}${prop.date ? ' du ' + jour(prop.date) : ''}, trouvé dans le Drive. Vérifie, complète, puis enregistre.</p><input type="hidden" name="docDate" value="${h(prop.date || '')}"><input type="hidden" name="dossier" value="${h(prop.dossier || '')}">` : ''}${manque(v).length ? `<p class="alerte">À préciser : ${manque(v).join(', ')}.</p>` : ''}${id && !prop && v.statut !== 'vente' ? `<div class="l suivi fixe"><span>${attendActe(v) ? `<small>${motCredit(v)}</small>` : ''}${etat.suivi ? delais(v, v.statut === 'annule') : ''}</span>${etat.suivi ? etapesAffaire(v) : ''}</div>` : ''}<label>Bien<input name="bien" value="${h(v.bien)}" maxlength="60" autocomplete="off" placeholder="Rue et numéro"></label>
  ${choisir('Où en est la vente', 'statut', STATUTS, v.statut)}
  <div class="duo"><label>Prix de vente (€)<input name="prix" inputmode="decimal" value="${v.prix ? virgule(v.prix) : ''}"></label><label>Honoraires HTVA (€)<input name="hono" inputmode="decimal" value="${v.hono ? virgule(v.hono) : ''}" ${id && !prop ? 'data-main="1"' : ''}></label></div>
  ${id ? '' : `<p class="info" style="margin-top:0">Proposé : ${pc(t.hono)} du prix, minimum ${rond(t.mini)}. À vérifier dans la convention.</p>`}
  ${etat.suivi ? `<label>Mandat (convention de vente) signé le<input type="date" name="mandat" max="${etat.aujourdhui}" value="${h(v.mandat || '')}"></label><label>Offre signée des deux côtés le<input type="date" name="offre" value="${h(v.offre || '')}"></label>` : ''}<div class="duo">${etat.suivi ? `<label>Compromis signé le<input type="date" name="compromis" value="${h(v.compromis || '')}"></label>` : ''}<label>Acte, prévu ou signé<input type="date" name="acte" value="${h(v.acte)}"></label></div>
  <div class="duo">${choisir('Condition de crédit', 'credit', [['', 'À préciser'], ['non', 'Non'], ['oui', 'Oui, en attente'], ['ok', 'Crédit accordé'], ['refus', 'Crédit refusé'], ['nonrefus', 'Non, mais crédit refusé']], v.credit || '')}<label data-credit>Jusqu'au<input type="date" name="creditDate" value="${h(v.creditDate || '')}"></label></div><p class="info" data-refus style="margin-top:0">Si la vente tombe, choisis « Annulée » plus haut : ses honoraires et ses commissions ne comptent plus. Si l'agence doit être payée quand même, laisse-la en cours jusqu'au paiement.</p>
  ${choisir('Qui s\'occupe des visites', 'suivi', [['', 'Celui qui a rentré le bien'], ['martin', PAS_COMPTE]].concat(etat.equipe.agents.filter(a => !a.parti || a.id === v.suivi).map(a => [a.id, a.nom])), v.suivi || '')}<p class="info" style="margin-top:0">Ne change pas les commissions.</p>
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
// Une proposition du Drive remplit la fiche ; rien n'est enregistré avant le bouton
function depuisDrive(x, v) {
  const t = etat.equipe.taux, r = Object.assign({}, v), rang = { vente: 0, offre: 1, compromis: 2 };
  if (!v.bien) r.bien = x.bien;
  if (x.type === 'dossier') { r.statut = 'vente'; r.docDate = etat.aujourdhui; }
  else if (!(rang[v.statut] > rang[x.type])) r.statut = x.type;
  if (x.prix) { r.prix = x.prix; if (!v.hono || x.prix !== v.prix) r.hono = v.hono && v.prix && Math.abs(v.hono / v.prix * 100 - t.hono) > 0.01 ? v.hono : cent(Math.max(x.prix * t.hono / 100, v.hono && v.hono < t.mini ? 0 : t.mini)); }
  if (x.agent && !v.inQui) r.inQui = x.agent;
  if (x.out && !v.outQui) { r.outQui = x.out; r.outPct = t.out; }
  if (x.date && (x.type === 'compromis' || x.type === 'offre')) r[x.type] = x.date;
  if (x.acte) r.acte = x.acte;
  if (x.credit) { r.credit = x.credit; r.creditDate = x.creditDate || ''; }
  return r;
}
function calculAffaire() {
  const f = fiche.querySelector('form'), v = { hono: nombre(f.hono.value), inQui: f.inQui.value, inPct: nombre(f.inPct.value), outQui: f.outQui.value, outPct: nombre(f.outPct.value) }, p = partsDe(v);
  ['in', 'out'].forEach(r => { fiche.querySelector(`[data-part=${r}]`).hidden = !v[r + 'Qui'] || v[r + 'Qui'] === 'martin'; });
  fiche.querySelector('[data-credit]').style.visibility = f.credit.value === 'oui' || f.credit.value === 'refus' ? '' : 'hidden'; fiche.querySelector('[data-refus]').hidden = !/refus/.test(f.credit.value);
  $('#calcul').innerHTML = p.map(x => `<div class="l"><span>${h(nomAgent(x.qui))}<small>${x.role === 'in' ? 'Bien rentré' : 'Acquéreur trouvé'}, ${pc(x.pct)}</small></span><span class="n">${euros(x.montant)}</span></div>`).join('') + `<div class="l"><span>Reste à l'agence</span><span class="n">${euros(v.hono - somme(p))}</span></div>`;
}
function ficheAgent(id) {
  const l = etat.affaires.filter(v => v.statut !== 'annule').sort(parDate).flatMap(partsDe).filter(x => x.qui === id), nom = nomAgent(id), cours = l.filter(x => enCours(x.v)), finis = l.filter(x => x.v.statut === 'fini'), biens = etat.affaires.filter(v => v.statut === 'vente' && v.inQui === id), an = anCourant(), confies = etat.affaires.filter(v => v.statut === 'vente' && v.inQui !== id && suiviPar(v) === id);
  const f = couts(true).filter(x => x.f && x.poste === COMMISSIONS && x.qui === nom && x.date.startsWith(an)).sort((a, b) => b.date.localeCompare(a.date));
  const lignes = x => x.map(y => `<button type="button" class="l" data-affaire="${h(y.v.id)}"><span>${h(y.v.bien)}<small>${y.role === 'in' ? 'Bien rentré' : 'Acquéreur trouvé'}, ${pc(y.pct)} de ${euros(y.v.hono)}</small><small>${y.v.acte ? 'Acte : ' + jour(y.v.acte) : 'Date d\'acte à fixer'}</small></span><span class="n">${euros(y.montant)}</span></button>`).join('');
  ouvrir(nom, `<div class="somme"><b class="n">${euros(somme(cours))}</b><span>de commissions à venir, hors TVA</span></div><div class="liste">${lignes(cours) || '<p class="vide">Rien en cours.</p>'}</div>
  ${biens.length ? `<h2>Ses biens en vente : ${rond(biens.reduce((t, v) => t + v.hono * v.inPct / 100, 0))} possibles (IN)</h2><div class="liste">${biens.map(ligneBien).join('')}</div>` : ''}${confies.length ? `<h2>Visites pour un autre : ${confies.length}</h2><div class="liste">${confies.map(ligneBien).join('')}</div>` : ''}${finis.length ? `<h2>Commissions payées</h2><div class="liste">${lignes(finis)}</div>` : ''}
  <h2>Ses factures de ${an} : ${euros(somme(f))} hors TVA</h2><div class="liste">${f.map(x => ligneMontant(x, x.detail || x.qui, jour(x.date))).join('') || '<p class="vide">Aucune facture cette année.</p>'}</div>`);
}
function ficheObjectifs() {
  const o = (etat.equipe.objectifs || {})[anEquipe] || {}, champB = (n, t, v) => `<label>${h(t)} (€)<input name="${n}" inputmode="decimal" value="${v ? virgule(v) : ''}" placeholder="À fixer"></label>`;
  ouvrir('Objectifs ' + anEquipe, `<p class="info" style="margin-top:0">Honoraires hors TVA à apporter dans l'année. Laisse vide ce qui n'est pas encore décidé ensemble.</p>${champB('agence', 'Agence', (etat.objectifs || {})[anEquipe])}${etat.equipe.agents.filter(a => !a.parti).map(a => champB('g_' + h(a.id), a.nom, o[a.id])).join('')}${champB('g_martin', PAS_COMPTE, o.martin)}<p class="info" id="totalobj"></p><button type="button" class="p w" data-garderobjectifs>Enregistrer</button>`);
  totalObjectifs();
}
function totalObjectifs() {
  const f = [...fiche.querySelectorAll('[name^=g_]')].reduce((t, i) => t + nombre(i.value), 0), a = nombre(fiche.querySelector('[name=agence]').value);
  $('#totalobj').textContent = `Total de chacun : ${euros(f)}${a ? f < a - 0.5 ? `, encore ${euros(a - f)} à répartir` : f > a + 0.5 ? `, ${euros(f - a)} de plus que l'agence` : ', égal à l\'agence' : ''}.`;
}
function ficheReglEquipe() {
  const t = etat.equipe.taux, c = (n, x, u) => `<label>${x}<input name="${n}" inputmode="decimal" value="${virgule(t[n])}"></label>`;
  ouvrir('Équipe', `<h2>Pourcentages proposés</h2><p class="info" style="margin-top:0">Pour les prochaines ventes. Celles déjà notées ne changent pas, et tu peux mettre un autre pourcentage dans chaque vente.</p>
  ${c('inAgence', 'IN, bien venu de l\'agence (%)')}${c('inAgent', 'IN, bien venu de l\'agent (%)')}${c('out', 'OUT, acquéreur trouvé (%)')}<div class="duo">${c('hono', 'Honoraires (% du prix)')}${c('mini', 'Minimum (€)')}</div>
  <h2>Collaborateurs</h2><p class="info" style="margin-top:0">Efface un nom pour le retirer des choix. Ses ventes restent. Garde le nom écrit comme sur ses factures.</p>${etat.equipe.agents.filter(a => !a.parti).map(a => `<label>Nom<input name="n_${h(a.id)}" value="${h(a.nom)}" maxlength="60" autocomplete="off"></label>`).join('')}<label>Nouveau collaborateur<input name="nouveau" maxlength="60" autocomplete="off" placeholder="Prénom et nom"></label>
  <button type="button" class="p w" data-gardequipe>Enregistrer</button>`);
}

function connexion(t) {
  $('#titre').textContent = NOM; $('nav').hidden = $('#actualiser').hidden = $('#reglages').hidden = true;
  vue.innerHTML = `<div class="bloc"><p>${h(t || 'Colle ici ton lien personnel. Tu ne devras le faire qu\'une fois.')}</p><label>Lien personnel<input id="code" autocomplete="off" autocapitalize="off" spellcheck="false"></label><button class="p w" data-connexion>Ouvrir les comptes</button></div>`;
}
/* Code secret : gardé en mémoire seulement, redemandé à l'ouverture et après 5 minutes d'absence */
let premierChoix = null, aChoisir = false;
function verrouiller(i = {}) {
  code = null; etat = null; if (fiche.open) fiche.close();
  if (i.choisir) { aChoisir = true; premierChoix = null; }
  $('#titre').textContent = NOM; $('nav').hidden = $('#actualiser').hidden = $('#reglages').hidden = true;
  const t = i.attendre ? `Trop d'erreurs. Réessaie dans ${i.attendre} minute${i.attendre > 1 ? 's' : ''}.` : i.reste ? `Code incorrect. Encore ${i.reste} essai${i.reste > 1 ? 's' : ''}.`
    : i.different ? 'Les deux codes sont différents. Choisis-en un à 4 chiffres.' : aChoisir ? premierChoix ? 'Tape-le une deuxième fois.' : 'Choisis un code à 4 chiffres. Il te sera demandé à chaque ouverture.' : 'Tape ton code à 4 chiffres.';
  vue.innerHTML = `<div class="code"><p id="aide" role="status">${t}</p><input id="pin" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" aria-labelledby="aide"></div>`;
  $('#pin').focus();
}
function saisirCode(v) {
  if (aChoisir && !premierChoix) { premierChoix = v; return verrouiller(); }
  if (aChoisir && premierChoix !== v) { premierChoix = null; return verrouiller({ different: true }); }
  if (!aChoisir) code = v;
  $('#aide').textContent = 'Ouverture…'; $('#pin').disabled = true; ouvrirAvecCode(aChoisir ? { nouveauCode: v } : {});
}
async function ouvrirAvecCode(d) {
  if (await agir('etat', d)) aChoisir = false; else if (code || d.nouveauCode) { if (!$('#pin') || $('#pin').disabled) verrouiller(); }
  else if (cle && !$('#pin')) vue.innerHTML = '<p class="vide">Pas de connexion.</p><p><button class="s w" data-reessayer>Réessayer</button></p>';
}

/* Fiches */
function ouvrir(titre, corps) {
  fiche.innerHTML = `<form method="dialog"><div class="tete"><strong>${h(titre)}</strong><button class="lien" value="fermer" formnovalidate>Fermer</button></div>${corps}</form>`;
  if (!fiche.open) fiche.showModal(); fiche.scrollTop = 0;
}
const menu = (t, n, l, v) => `<label>${t}<select name="${n}">${v == null || v === '' ? '<option value="" selected>Choisir…</option>' : ''}${l.map(x => { const [c, y] = Array.isArray(x) ? x : [x, x]; return `<option value="${h(c)}" ${String(c) === String(v) ? 'selected' : ''}>${h(y)}</option>`; }).join('')}</select></label>`;
const TAUX = [[0, 'Sans TVA, ou inconnue'], [6, '6 %'], [12, '12 %'], [21, '21 %']];
const effacer = (attr, id, t) => `<button type="button" class="danger" data-${attr}="${h(id)}" data-confirmer>${t}</button>`;
function ficheFacture(id) {
  const f = etat.factures.find(x => x.id === id); if (!f) return;
  ouvrir(f.qui, `${f.copie ? '<p class="alerte">Même numéro, même date et même montant qu\'un autre fichier. Elle n\'est comptée qu\'une fois.</p>' : f.aVerifier.length ? `<p class="alerte">À vérifier : ${h(f.aVerifier.join(', '))}.</p>` : ''}
  <div class="somme"><b class="n">${euros(f.ttc)}</b><span>${f.credit ? 'Note de crédit' : f.sens === 'vente' ? 'Facture client' : 'Facture'} du ${jour(f.date)}${f.num ? ', n° ' + h(f.num) : ''}${f.detail ? '<br>' + h(f.detail) : ''}</span></div>
  <div class="liste" style="margin-bottom:14px"><div class="l"><span>Hors TVA</span><span class="n">${euros(f.ttc - f.tva)}</span></div><div class="l"><span>TVA<small>${MOTS_TVA[f.etatTva]}</small></span><span class="n">${euros(f.tva)}</span></div></div>
  <p><a class="lien" style="padding:0" target="_blank" rel="noopener" href="https://drive.google.com/file/d/${encodeURIComponent(f.id)}/view">Voir la facture</a></p>
  ${f.reste === undefined ? '' : blocPaiement(f)}${f.copie ? '' : `${f.reste === undefined ? '' : `<details ${f.aVerifier.length ? 'open' : ''}><summary>Corriger la facture</summary>`}${f.sens === 'vente' ? menu('Type', 'type', etat.types, f.type) : menu('Poste', 'poste', etat.postes, f.poste) + `<label class="coche"><input type="checkbox" name="tous"><span>Même poste pour tout « ${h(f.qui)} »</span></label>`}
  ${f.indique && Math.abs(f.indique - Math.abs(f.ttc)) > 0.004 ? `<p><button type="button" class="s w" data-remplir="${champ(f.indique)}">Mettre ${euros(f.indique)}, le total lu dans la facture</button></p>` : ''}
  <div class="duo"><label>Total, TVA comprise (€)<input name="ttc" inputmode="decimal" value="${champ(Math.abs(f.ttc))}"></label><label>dont TVA (€)<input name="tva" inputmode="decimal" value="${champ(Math.abs(f.tva))}"></label></div>
  <label>Date de la facture<input type="date" name="date" value="${h(f.date || '')}"></label>
  ${f.ttcNom !== undefined && Math.abs(f.ttcNom - Math.abs(f.ttc)) > 0.004 ? `<p class="info">Total corrigé : le nom du fichier dit ${euros(f.ttcNom)}.</p>` : ''}
  <button type="button" class="p w" data-corriger="${h(f.id)}">${f.aVerifier.length ? 'C\'est vérifié' : 'Enregistrer'}</button><p class="astuce">Le fichier du Drive ne change pas.</p>${f.reste === undefined ? '' : '</details>'}`}`);
  if (f.reste !== undefined) voirPaiement();
}
function blocPaiement(f) {
  const v = affaireDe(f), choix = !f.reste ? 'oui' : f.recu ? 'partie' : 'non', a = f.reste ? attentePaiement(f) : null;
  return `<h2>Paiement</h2>${a ? `<p class="${a.retard ? 'alerte' : 'info'}" style="margin-top:0">${f.recu ? 'Reste ' + euros(f.reste) + ' à recevoir. ' : ''}${h(a.t)}.</p>` : ''}
  <fieldset><legend>Le client a payé</legend><div class="choix">${[['oui', 'Oui'], ['partie', 'En partie'], ['non', 'Non']].map(x => `<label><input type="radio" name="paye" value="${x[0]}" ${x[0] === choix ? 'checked' : ''}><span>${x[1]}</span></label>`).join('')}</div></fieldset>
  <div class="duo" data-recu><label data-partie>Déjà reçu (€)<input name="recu" inputmode="decimal" value="${choix === 'partie' ? champ(f.recu) : ''}"></label><label>Reçu le<input type="date" name="recuLe" max="${etat.aujourdhui}" value="${h(f.recuLe || '')}"></label></div>
  ${f.type !== 'Vente' ? '' : v ? `<p><button type="button" class="s w" data-affaire="${h(v.id)}">Dates du mandat, de l'offre, du compromis et de l'acte</button></p>` : `<label>Offre signée des deux côtés le<input type="date" name="offre" value="${h(f.offre || '')}"></label><div class="duo"><label>Compromis signé le<input type="date" name="compromis" value="${h(f.compromis)}"></label><label>Acte, prévu ou signé<input type="date" name="acte" value="${h(f.acte)}"></label></div>`}
  <button type="button" class="p w" data-encaisser="${h(f.id)}">Enregistrer</button>`;
}
function voirPaiement() { const c = (fiche.querySelector('[name=paye]:checked') || {}).value; fiche.querySelector('[data-recu]').hidden = c === 'non'; fiche.querySelector('[data-partie]').hidden = c !== 'partie'; }
function ficheDepense(id) {
  const x = id ? etat.depenses.find(y => y.id === id) : { par: etat.payeurs[0], date: etat.aujourdhui, taux: 0 }; if (!x) return;
  const f = id && doublon(x);
  ouvrir(id ? x.lieu || x.poste : 'Nouvelle dépense', `${f ? `<p class="alerte">Une facture ${h(f.qui)} du même montant est arrivée le ${jour(f.date)}. Si c'est le même achat, efface cette dépense : sinon il compte deux fois.</p>` : ''}
  <label>Montant payé (€)<input class="gros" name="montant" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${x.montant ? champ(x.montant) : ''}"></label>
  ${menu('Poste', 'poste', etat.postes, x.poste)}<fieldset><legend>Payé avec</legend><div class="choix">${etat.payeurs.map(p => `<label><input type="radio" name="par" value="${h(p)}" ${p === x.par ? 'checked' : ''}><span>${h(p)}</span></label>`).join('')}</div></fieldset>
  <div class="duo"><label>Où ?<input name="lieu" maxlength="40" placeholder="facultatif" value="${h(x.lieu)}"></label><label>Date<input type="date" name="date" max="${etat.aujourdhui}" value="${h(x.date)}"></label></div>
  ${menu('TVA comprise dans le prix', 'taux', TAUX, x.taux)}<label>Note<input name="note" maxlength="140" autocomplete="off" placeholder="facultatif" value="${h(x.note)}"></label>
  ${id ? '' : '<p class="info">Si la facture arrivera dans le Drive, inutile de la noter ici.</p>'}
  <button type="button" class="p w" data-noter="${h(id || '')}" data-jeton="${Date.now().toString(36) + Math.random().toString(36).slice(2, 8)}">Enregistrer</button>${id ? effacer('oter', id, 'Effacer cette dépense') : ''}`);
  if (!id) fiche.querySelector('.gros').focus();
}
const champsFixe = r => `<label>Nom<input name="nom" maxlength="60" value="${h(r.nom)}"></label><div class="duo"><label>Montant payé (€)<input name="montant" inputmode="decimal" value="${champ(r.montant)}"></label><label>Premier mois<input type="month" name="debut" value="${h(r.debut)}" placeholder="2026-01"></label></div>${menu('TVA comprise dans le prix', 'taux', TAUX, r.taux || 0)}`;
function ficheRegulier(id) {
  const r = etat.reguliers.find(x => x.id === id); if (!r) return;
  let m = onglet === 'budget' ? mBudget : parMois && date ? date : moisCourant(); if (r.plan && m.slice(0, 4) !== r.an) m = r.an + '-12';
  const fixe = r.type === 'fixe';
  if (r.plan) return ouvrir(r.nom, `<label>${fixe ? 'Montant' : 'Prévu'} en ${nomMois(m)}, hors TVA (€)<input name="montant" inputmode="decimal" value="${champ(r.plan[+m.slice(5) - 1])}"></label>${m.slice(5) < '12' ? menu('Ce montant vaut', 'suite', [['mois', 'Seulement en ' + nomMois(m)], ['suite', 'De ' + nomMois(m) + ' à décembre']], 'mois') : ''}
  <p class="info">${fixe ? 'Total de ' : 'Prévu sur l\'année '}${r.an} : ${euros(r.plan.reduce((x, y) => x + y, 0))}.</p><button type="button" class="p w" data-modifier="${h(id)}" data-mois="${m}">Enregistrer</button>${fixe ? '' : `<p><button type="button" class="s w" data-detail="${h(r.nom)}">Voir les factures</button></p>`}${effacer('supprimer', id, (fixe ? 'Effacer pour ' : 'Retirer du budget ') + r.an)}`);
  if (r.type === 'budget') return ouvrir(r.nom, `<label>Enveloppe par ${r.annuel ? 'an' : 'mois'}, hors TVA (€)<input name="montant" inputmode="decimal" value="${champ(r.montant)}"></label><button type="button" class="p w" data-modifier="${h(id)}">Enregistrer</button><p><button type="button" class="s w" data-detail="${h(r.nom)}">Voir les factures</button></p>${effacer('supprimer', id, 'Retirer l\'enveloppe')}`);
  ouvrir(r.nom, `${champsFixe(r)}${m > r.debut ? menu('Ces changements valent', 'depuis', [['', 'Depuis le début'], [m, 'À partir de ' + nomMois(m)]].map(x => x[0] ? x : ['debut', x[1]]), 'debut') : ''}
  <p class="info">${(r.mois || []).length ? 'Revient en ' + r.mois.map(x => MOIS[x - 1]).join(', ') : 'Revient chaque mois'}${r.fin ? ", jusqu'en " + nomMois(r.fin) : ''}.</p>
  <button type="button" class="p w" data-modifier="${h(id)}">Enregistrer</button><p style="margin:10px 0 0"><button type="button" class="s w" data-arreter="${h(id)}" data-fin="${m}" data-confirmer>Arrêter après ${nomMois(m)}</button></p>${effacer('supprimer', id, 'Effacer, aussi pour les mois passés')}`);
}
function ficheAjout() {
  ouvrir('Dépense fixe', `<p class="info" style="margin-top:0">Pour un paiement régulier qui n'a pas de facture dans le Drive.</p>${champsFixe({ debut: mBudget || moisCourant() })}${menu('Fréquence', 'freq', [[1, 'Chaque mois'], [3, 'Tous les 3 mois'], [12, 'Une fois par an']], 1)}<button type="button" class="p w" data-creer>Ajouter au budget</button>`);
}
// Moyenne des 12 derniers mois terminés, proposée comme montant
function moyennePoste(p) { const fin = moisCourant(), debut = moisPlus(fin, -12); return somme(couts(true).filter(x => x.poste === p && !x.fixe && x.date.slice(0, 7) >= debut && x.date.slice(0, 7) < fin)) / 12; }
function ficheEnveloppe() {
  const l = etat.postes.filter(p => p !== COMMISSIONS && !etat.reguliers.some(r => r.type === 'budget' && !r.an && r.nom === p) && !aPlan(p, (mBudget || moisCourant()).slice(0, 4))), v = grouper(couts(true).filter(x => l.includes(x.poste) && !x.fixe), x => x.poste).map(x => x[0])[0] || l[0];
  if (!l.length) return informer('Tous les postes ont déjà une enveloppe.');
  ouvrir('Enveloppe', `<p class="info" style="margin-top:0">Les factures et les dépenses de ce poste en sont déduites. Montant hors TVA.</p>${menu('Poste', 'poste', l, v)}<label>Montant (€)<input name="montant" inputmode="decimal" value="${champ(Math.round(moyennePoste(v)))}"></label><p class="info" id="moy">En moyenne ${rond(moyennePoste(v))} par mois sur les 12 derniers mois.</p>${menu('Fréquence', 'freq', [[1, 'Par mois'], [12, 'Par an']], 1)}<button type="button" class="p w" data-creerenv>Ajouter au budget</button>`);
}
const GROUPES = { fournisseurs: 'Factures fournisseurs', creditsFournisseurs: 'Notes de crédit fournisseurs', clients: 'Factures clients et notes de crédit' };
function ficheReglages() {
  ouvrir('Réglages', `<h2>Code à l'ouverture</h2><label class="inter" style="border-radius:14px;border:0"><span>Demander le code<small>À chaque ouverture et après 5 minutes d'absence</small></span><input type="checkbox" role="switch" name="demander" ${etat.sansCode ? '' : 'checked'}></label>
  <p class="astuce">Sans code, toute personne qui tient le téléphone déverrouillé, ou qui a le lien personnel, peut voir les comptes.</p><button type="button" class="s w" data-codes>Enregistrer le choix du code</button>
  <h2>Dossiers du Drive</h2><p class="info" style="margin-top:0">Pour changer un dossier, colle son lien. Pour en ajouter un (une nouvelle année), utilise la case vide.</p>
  ${Object.keys(GROUPES).map(g => `<label>${GROUPES[g]}${(etat.dossiers[g] || []).concat(['']).map(x => `<input name="${g}" value="${h(x)}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Lien d'un autre dossier" aria-label="${GROUPES[g]}">`).join('')}</label>`).join('')}
  <button type="button" class="p w" data-dossiers>Enregistrer les dossiers</button>`);
}

/* Gestes */
const champs = () => Object.fromEntries(new FormData(fiche.querySelector('form')));
const prefixes = (c, p) => Object.fromEntries(Object.entries(c).filter(x => x[0].startsWith(p)).map(x => [x[0].slice(p.length), x[1]]));
document.addEventListener('click', e => {
  const rang = e.target.closest('tr[data-agent]'); if (rang) return ficheAgent(rang.dataset.agent); const chacun = e.target.closest('tr[data-chacun]'); if (chacun) return ficheChacun(chacun.dataset.chacun);
  const b = e.target.closest('button'); if (!b) { if (e.target === fiche) fiche.close(); return; }
  const d = b.dataset; clique = b;
  if ('confirmer' in d && !d.sur) { d.sur = 1; b.textContent = 'Toucher encore pour confirmer'; return; }
  if (b.id === 'actualiser') agir('etat');
  else if (b.id === 'reglages') ficheReglages();
  else if (b.id === 'plus') { if (etat) ficheDepense(); }
  else if ('reessayer' in d) ouvrirAvecCode({});
  else if ('connexion' in d) { const c = lireCode($('#code').value.trim()); if (c) { memoriser(c); ouvrirAvecCode({}); } else informer("Ce lien n'est pas complet. Copie-le en entier."); }
  else if (d.o) { onglet = d.o; if (onglet === 'budget') mBudget = null; dessiner(); scrollTo(0, 0); }
  else if (d.mb) { mBudget = moisPlus(mBudget, +d.mb); dessiner(); }
  else if (d.allermois) { mBudget = d.allermois; dessiner(); }
  else if (d.vmois) { if (d.vmois > finVentes()) return; parMois = true; date = d.vmois; dessiner(); }
  else if (d.par && !b.closest('dialog')) { coutPar = d.par; dessiner(); }
  else if (d.duree) { const m = d.duree === 'mois'; if (m !== parMois) { parMois = m; date = m ? (date === anCourant() ? moisCourant() : date + (date > anCourant() ? '-01' : '-12')) : date.slice(0, 4); } dessiner(); }
  else if (d.recule) { date = parMois ? moisPlus(date, +d.recule) : String(+date + +d.recule); dessiner(); }
  else if (d.tva) { ht = d.tva === 'ht'; dessiner(); }
  else if (d.cout) ficheAnnee(d.cout, couts(ht).filter(x => x[coutPar] === d.cout), date.slice(0, 4), parMois && date);
  else if (d.type) ficheAnnee(d.type, ventes(ht).filter(x => x.type === d.type), date.slice(0, 4), parMois && date);
  else if (d.detail) ficheAnnee(d.detail, couts(true).filter(x => x.poste === d.detail && !x.fixe), mBudget.slice(0, 4), mBudget);
  else if ('affaire' in d) ficheAffaire(d.affaire);
  else if (d.proposition) { const x = etat.propositions.find(y => y.id === d.proposition); if (x) ficheAffaire(x.vente, x); }
  else if (d.ignorer) agir('ignorerDrive', { id: d.ignorer }, 'Proposition ignorée');
  else if (d.agent) ficheAgent(d.agent);
  else if (d.anequipe) { anEquipe = String(+anEquipe + +d.anequipe); ficheVoirObjectifs(); }
  else if (d.antrim) { anTrim = String(+anTrim + +d.antrim); dessiner(); }
  else if ('commissions' in d) ficheCommissions();
  else if ('finies' in d) ficheFinies();
  else if ('voirobjectifs' in d) ficheVoirObjectifs();
  else if ('objectifs' in d) ficheObjectifs();
  else if ('reglequipe' in d) ficheReglEquipe();
  else if ('garderaffaire' in d) { const c = champs(); agir('garderAffaire', Object.assign({}, c, { id: d.garderaffaire, jeton: d.jeton, facture: 'facture' in c }), 'Vente enregistrée'); }
  else if (d.oteraffaire) agir('oterAffaire', { id: d.oteraffaire }, 'Vente supprimée');
  else if ('garderobjectifs' in d) { const c = champs(); agir('reglerObjectifs', { an: anEquipe, agence: c.agence, gens: prefixes(c, 'g_') }, 'Objectifs enregistrés'); }
  else if ('gardequipe' in d) { const c = champs(); agir('reglerEquipe', { taux: c, agents: prefixes(c, 'n_'), nouveau: c.nouveau }, 'Enregistré'); }
  else if ('sens' in d) { sensVu = d.sens; limite = 40; dessiner(); }
  else if ('avoir' in d) { aVoir = d.avoir; limite = 40; dessiner(); }
  else if ('plus' in d) { limite += 40; $('#lignes').innerHTML = lignesFactures(); }
  else if ('ouvertes' in d) ficheOuvertes();
  else if ('mandats' in d) { anMandats = null; quiMandats = '*'; ficheMandats(); }
  else if ('anmandats' in d) { anMandats = d.anmandats; ficheMandats(); }
  else if ('quibiens' in d) { quiBiens = d.quibiens; dessiner(); }
  else if ('quimandats' in d) { quiMandats = d.quimandats; ficheMandats(); }
  else if ('estimations' in d) ficheEstimations(d.estimations);
  else if ('anestim' in d) { anEstim = d.anestim; ficheEstimations(); }
  else if ('quiestim' in d) { quiEstim = d.quiestim; ficheEstimations(); }
  else if (d.estim) ficheEstim(d.estim);
  else if (d.contact) agir('suivreEstimation', { id: d.contact, contact: true }, 'Relance notée');
  else if (d.garderestim) { const c = champs(); agir('suivreEstimation', { id: d.garderestim, etat: c.etat, relance: c.etat ? undefined : c.relance, raison: c.raison, note: c.note, agent: c.agent }, 'Enregistré'); }
  else if (d.encaisser) { const c = champs(); agir('encaisser', { id: d.encaisser, paye: c.paye, recu: c.recu, recuLe: c.recuLe, offre: c.offre, compromis: c.compromis, acte: c.acte }, 'Paiement enregistré'); }
  else if (d.facture) ficheFacture(d.facture);
  else if (d.depense) ficheDepense(d.depense);
  else if (d.regulier) ficheRegulier(d.regulier);
  else if ('ajouter' in d) ficheAjout();
  else if ('enveloppe' in d) ficheEnveloppe();
  else if (d.corriger) { const c = champs(); const i = n => fiche.querySelector(`[name=${n}]`), neuf = i('ttc').value !== i('ttc').defaultValue;
    agir('corriger', { id: d.corriger, poste: c.poste, type: c.type, ttc: c.ttc, date: c.date || undefined, tva: neuf && !i('tva').dataset.main ? undefined : c.tva, tous: 'tous' in c }, 'Enregistré'); }
  else if (d.remplir) { const i = fiche.querySelector('[name=ttc]'); i.value = d.remplir; i.dispatchEvent(new Event('input', { bubbles: true })); b.closest('p').remove(); }
  else if ('noter' in d) { const c = champs(); if (!c.montant) return informer('Indique un montant.'); if (!c.poste) return informer('Choisis un poste.'); agir('noterDepense', Object.assign({ id: d.noter, jeton: d.jeton }, c), 'Dépense enregistrée'); }
  else if (d.oter) agir('effacerDepense', { id: d.oter }, 'Dépense effacée');
  else if (d.modifier) { const c = champs(); if (c.depuis === 'debut') delete c.depuis; if (d.mois) c.mois = d.mois; agir('modifierRegulier', Object.assign({ id: d.modifier }, c), 'Enregistré'); }
  else if (d.arreter) agir('arreterRegulier', { id: d.arreter, fin: d.fin }, 'Enregistré');
  else if (d.supprimer) agir('supprimerRegulier', { id: d.supprimer }, 'Retiré du budget');
  else if ('creer' in d) { const c = champs(), n = +String(c.debut).slice(5); agir('ajouterRegulier', { nom: c.nom, montant: c.montant, taux: c.taux, debut: c.debut, mois: c.freq === '12' ? [n] : c.freq === '3' ? [0, 3, 6, 9].map(x => (n - 1 + x) % 12 + 1).sort((x, y) => x - y) : [] }, 'Ajoutée au budget'); }
  else if ('creerenv' in d) { const c = champs(); agir('ajouterRegulier', { poste: c.poste, montant: c.montant, annuel: c.freq === '12' }, 'Enveloppe ajoutée'); }
  else if ('codes' in d) agir('reglerCode', { demander: 'demander' in champs() }, 'Choix enregistré');
  else if ('dossiers' in d) { const f = new FormData(fiche.querySelector('form')); agir('reglerDossiers', { dossiers: Object.fromEntries(Object.keys(GROUPES).map(g => [g, f.getAll(g)])) }, 'Dossiers enregistrés'); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'pin') { const v = t.value = t.value.replace(/\D/g, ''); if (v.length === 4) saisirCode(v); }
  else if (t.name === 'tva' && t.form && t.form.ttc) t.dataset.main = 1;
  else if (t.name === 'ttc') { // la TVA suit le nouveau total, sauf si elle a été tapée à la main
    const v = t.form.tva, x = s => +String(s).replace(/\s/g, '').replace(',', '.') || 0;
    if (!v.dataset.main && x(t.defaultValue)) v.value = champ(x(t.value) * x(v.defaultValue) / x(t.defaultValue));
  }
  else if (t.form && $('#calcul')) {
    if (t.name === 'hono') t.dataset.main = 1;
    if (t.name === 'prix' && !t.form.hono.dataset.main) { const x = nombre(t.value), y = etat.equipe.taux; t.form.hono.value = x ? virgule(cent(Math.max(x * y.hono / 100, y.mini))) : ''; }
    calculAffaire();
  }
  else if (t.form && $('#totalobj')) totalObjectifs();
  else if (t.id === 'filtrer') { filtre = t.value; $('#couts').innerHTML = listeCouts(); }
  else if (t.id === 'chercher') { recherche = t.value; limite = 40; $('#lignes').innerHTML = lignesFactures(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'martin') { avecMartin = e.target.checked; range.ecrire('finance_synectics_martin', avecMartin ? 'oui' : 'non'); dessiner(); $('#martin').focus({ preventScroll: true }); return; }
  if (e.target.name === 'paye') return voirPaiement();
  if (e.target.name === 'etat') return siEtat();
  if ($('#calcul') && e.target.form) { // autre personne ou autre origine : le pourcentage habituel revient, encore modifiable
    const g = e.target.form, y = etat.equipe.taux;
    if (e.target.name === 'inQui' || e.target.name === 'origine') g.inPct.value = virgule(g.origine.value === 'agence' ? y.inAgence : y.inAgent);
    if (e.target.name === 'outQui') g.outPct.value = virgule(y.out);
    calculAffaire(); return;
  }
  const f = e.target.form; if (!$('#moy') || !f || !/^(poste|freq)$/.test(e.target.name)) return;
  const m = moyennePoste(f.poste.value); $('#moy').textContent = `En moyenne ${rond(m)} par mois sur les 12 derniers mois.`; f.montant.value = champ(Math.round(m * +f.freq.value));
});
document.addEventListener('submit', e => { if (!e.submitter || e.submitter.value !== 'fermer') e.preventDefault(); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('dialog input')) { e.preventDefault(); e.target.blur(); } });
fiche.addEventListener('close', () => { document.body.append($('#info')); if (etat) dessiner(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cache = Date.now(); return; }
  if (!cle || !code) return;
  if (cache && Date.now() - cache > 300000 && !(etat && etat.sansCode)) verrouiller(); else if (!fiche.open) agir('etat');
});

/* Démarrage */
const duLien = lireCode(location.hash.slice(1));
if (duLien) memoriser(duLien); else { try { cle = JSON.parse(range.lire(CLE) || 'null'); } catch (e) {} }
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (cle) ouvrirAvecCode({}); else dessiner();
