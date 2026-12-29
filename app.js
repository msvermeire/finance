'use strict';
const $ = s => document.querySelector(s), vue = $('#vue'), fiche = $('#fiche');
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const TITRES = { budget: 'Budget', couts: 'Coûts', ventes: "Chiffre d'affaires", factures: 'Factures' }, CLE = 'finance_synectics_cle', NOM = 'Finance Synectics';
const range = { lire: c => { try { return localStorage.getItem(c); } catch (e) { return null; } }, ecrire: (c, v) => { try { localStorage.setItem(c, v); } catch (e) {} } };
let code = null, cache = 0, cle = null, etat = null, onglet = 'budget', occupe = false;
let mBudget = null, parMois = true, date = null, coutPar = 'poste', filtre = '', ht = true, recherche = '', aVoir = false, limite = 40, sensVu = '';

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
  vue.innerHTML = { budget: vueBudget, couts: vueCouts, ventes: vueVentes, factures: vueFactures }[onglet]();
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
function commandes() {
  const auj = etat.aujourdhui.slice(0, parMois ? 7 : 4); if (!date || date.length !== auj.length) date = auj;
  return `<div class="bascule">${bouton('duree', 'mois', 'Par mois', parMois)}${bouton('duree', 'an', 'Par an', !parMois)}</div>
  <div class="mois"><button data-recule="-1" ${date > premierMois().slice(0, auj.length) ? '' : 'disabled'} aria-label="Période précédente">‹</button><b>${parMois ? maj(nomMois(date)) : date}</b><button data-recule="1" ${date >= auj ? 'disabled' : ''} aria-label="Période suivante">›</button></div>`;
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
  const cmd = commandes(), v = ventes(ht), c = couts(ht), l = v.filter(x => x.date.startsWith(date)), ca = somme(l), cout = somme(c.filter(x => x.date.startsWith(date))), an = date.slice(0, 4), res = ca - cout;
  const sansLoyer = !etat.reguliers.some(r => r.type === 'fixe' && r.debut <= (parMois ? date : date + '-12'));
  const but = (etat.objectifs || {})[an], fait = but ? somme(ventes(true).filter(x => x.date.startsWith(an))) : 0;
  const objectif = but ? `<div class="liste" style="margin-bottom:14px"><div class="l"><span class="env" style="flex:1"><span><span>Ventes prévues en ${an}</span><span class="n">${euros(but)}</span></span>${jauge(fait / but * 100)}<small>${euros(fait)} vendus hors TVA, ${fait < but ? 'reste ' + euros(but - fait) : 'objectif atteint'}</small></span></div></div>` : '';
  return `${cmd}${choixTva()}<div class="somme"><b class="n">${euros(ca)}</b><span>vendus ${periode()}, ${unite()}</span></div>
  <div class="duoch"><div><span>Coûts</span><b class="n">${euros(cout)}</b></div><div><span>Résultat</span><b class="n ${res < 0 ? 'moins' : ''}">${euros(res)}</b></div></div>
  ${barres(douze(an).map(m => [m, somme(v.filter(x => x.date.startsWith(m)))]), parMois ? date : '', 'vmois')}
  ${objectif}<p class="info">Le résultat ne compte que ce qui est dans l'appli. ${etat.reguliers.some(r => r.type === 'fixe' && r.an === an) ? 'Salaires, charges, assurances, amortissements et impôt de ' + an + ' viennent de la banque et de la comptabilité. De petits frais sans facture dans le Drive manquent encore' : aPlan('', an) ? 'L\'impôt des sociétés et la TVA à payer manquent, comme les assurances que tu n\'as pas notées avec « + »' : 'Salaires, leasings, impôts et TVA à payer sans facture dans le Drive manquent'} : le vrai résultat est plus bas.${sansLoyer ? ' Le loyer n\'est pas compté pour cette période.' : ''}</p>
  <h2>Par type</h2>${l.length ? lignesCle(grouper(l, x => x.type), 'type') : '<div class="liste"><p class="vide">Aucune vente sur cette période.</p></div>'}
  ${l.length ? `<h2>Factures clients</h2><div class="liste">${l.sort((a, b) => b.date.localeCompare(a.date)).map(x => ligneMontant(x, x.qui, jour(x.date) + (x.montant < 0 ? ', note de crédit' : '') + (x.detail ? ', ' + x.detail : ''))).join('')}</div>` : ''}`;
}

/* Factures */
const MOTS_TVA = { lue: 'Lue dans la facture', main: 'Corrigée à la main', habituelle: 'Taux habituel de ce fournisseur', attente: 'Provisoire, la facture n\'est pas encore lue', estimee: 'Estimée à 21 %' };
function lignesFactures() {
  const q = simple(recherche), tout = etat.factures.map(f => ({ f, date: f.date, t: f.qui + ' ' + f.detail + ' ' + (f.num || '') + ' ' + (f.poste || f.type) + ' ' + euros(Math.abs(f.ttc)) }))
    .concat(etat.depenses.map(d => ({ d, date: d.date, t: d.lieu + ' ' + d.poste + ' ' + d.note + ' ' + euros(d.montant) })));
  const l = tout.filter(x => (!sensVu || (x.f ? x.f.sens : 'achat') === sensVu) && simple(x.t).replace(/\u00a0/g, ' ').includes(q) && (!aVoir || (x.f && x.f.aVerifier.length))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return (l.length ? '<div class="liste">' + l.slice(0, limite).map(({ f, d }) => f ? `<button class="l ${f.copie ? 'fait' : ''}" data-facture="${h(f.id)}"><span>${h(f.qui)}<small>${jour(f.date)}, ${f.sens === 'vente' ? 'client' : h(f.poste)}${f.credit ? ', note de crédit' : ''}</small>${f.copie ? '<small class="u">En double, pas comptée</small>' : f.aVerifier.length ? `<small class="u">${h(maj(f.aVerifier.join(', ')))}</small>` : ''}</span><span class="n">${euros(f.ttc)}</span></button>`
    : `<button class="l" data-depense="${h(d.id)}"><span>${h(d.lieu || d.poste)}<small>${jour(d.date)}, dépense notée${doublon(d) ? '' : d.note ? ', ' + h(d.note) : ''}</small>${doublon(d) ? '<small class="u">Peut-être aussi en facture</small>' : ''}</span><span class="n">${euros(d.montant)}</span></button>`).join('') + '</div>' : '<p class="vide">Rien trouvé.</p>')
    + (l.length > limite ? '<p><button class="s w" data-plus>Voir les suivantes</button></p>' : '');
}
// Une dépense notée avec « + » dont la facture est arrivée ensuite : même montant, à 10 jours près
const doublon = d => etat.factures.find(f => f.sens === 'achat' && !f.credit && !f.copie && f.date && Math.abs(f.ttc - d.montant) < 0.005 && Math.abs(Date.parse(f.date) - Date.parse(d.date)) <= 864e6);
function vueFactures() {
  const der = s => (etat.factures.find(f => f.sens === s && f.date) || {}).date, n = etat.factures.filter(f => f.aVerifier.length && (!sensVu || f.sens === sensVu)).length; if (!n) aVoir = false;
  return `<div class="duoch" style="margin-top:12px"><div><span>Dernier fournisseur</span><b>${jour(der('achat'))}</b></div><div><span>Dernier client</span><b>${jour(der('vente'))}</b></div></div>
  ${etat.aLire ? `<p class="info">Lecture de la TVA en cours : encore ${etat.aLire} facture${etat.aLire > 1 ? 's' : ''}. En attendant, leur TVA est provisoire.</p>` : ''}
  <div class="bascule">${bouton('sens', '', 'Tout', !sensVu)}${bouton('sens', 'achat', 'Fournisseurs', sensVu === 'achat')}${bouton('sens', 'vente', 'Clients', sensVu === 'vente')}</div>
  ${n ? `<div class="bascule petit">${bouton('avoir', '', 'Toutes', !aVoir)}${bouton('avoir', '1', 'À vérifier (' + n + ')', aVoir)}</div>` : ''}
  <input type="search" id="chercher" placeholder="Chercher un nom, un numéro, un montant…" aria-label="Chercher dans les factures" value="${h(recherche)}" style="margin:0 0 14px"><div id="lignes">${lignesFactures()}</div>`;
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
  ${f.copie ? '' : `${f.sens === 'vente' ? menu('Type', 'type', etat.types, f.type) : menu('Poste', 'poste', etat.postes, f.poste) + `<label class="coche"><input type="checkbox" name="tous"><span>Même poste pour tout « ${h(f.qui)} »</span></label>`}
  ${f.indique && Math.abs(f.indique - Math.abs(f.ttc)) > 0.004 ? `<p><button type="button" class="s w" data-remplir="${champ(f.indique)}">Mettre ${euros(f.indique)}, le total lu dans la facture</button></p>` : ''}
  <div class="duo"><label>Total, TVA comprise (€)<input name="ttc" inputmode="decimal" value="${champ(Math.abs(f.ttc))}"></label><label>dont TVA (€)<input name="tva" inputmode="decimal" value="${champ(Math.abs(f.tva))}"></label></div>
  <label>Date de la facture<input type="date" name="date" value="${h(f.date || '')}"></label>
  ${f.ttcNom !== undefined && Math.abs(f.ttcNom - Math.abs(f.ttc)) > 0.004 ? `<p class="info">Total corrigé : le nom du fichier dit ${euros(f.ttcNom)}.</p>` : ''}
  <button type="button" class="p w" data-corriger="${h(f.id)}">${f.aVerifier.length ? 'C\'est vérifié' : 'Enregistrer'}</button><p class="astuce">Le fichier du Drive ne change pas.</p>`}`);
}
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
document.addEventListener('click', e => {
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
  else if (d.vmois) { if (d.vmois > moisCourant()) return; parMois = true; date = d.vmois; dessiner(); }
  else if (d.par && !b.closest('dialog')) { coutPar = d.par; dessiner(); }
  else if (d.duree) { const m = d.duree === 'mois'; if (m !== parMois) { parMois = m; date = m ? (date === anCourant() ? moisCourant() : date + '-12') : date.slice(0, 4); } dessiner(); }
  else if (d.recule) { date = parMois ? moisPlus(date, +d.recule) : String(+date + +d.recule); dessiner(); }
  else if (d.tva) { ht = d.tva === 'ht'; dessiner(); }
  else if (d.cout) ficheAnnee(d.cout, couts(ht).filter(x => x[coutPar] === d.cout), date.slice(0, 4), parMois && date);
  else if (d.type) ficheAnnee(d.type, ventes(ht).filter(x => x.type === d.type), date.slice(0, 4), parMois && date);
  else if (d.detail) ficheAnnee(d.detail, couts(true).filter(x => x.poste === d.detail && !x.fixe), mBudget.slice(0, 4), mBudget);
  else if ('sens' in d) { sensVu = d.sens; limite = 40; dessiner(); }
  else if ('avoir' in d) { aVoir = !!d.avoir; limite = 40; dessiner(); }
  else if ('plus' in d) { limite += 40; $('#lignes').innerHTML = lignesFactures(); }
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
  else if (t.id === 'filtrer') { filtre = t.value; $('#couts').innerHTML = listeCouts(); }
  else if (t.id === 'chercher') { recherche = t.value; limite = 40; $('#lignes').innerHTML = lignesFactures(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'martin') { avecMartin = e.target.checked; range.ecrire('finance_synectics_martin', avecMartin ? 'oui' : 'non'); dessiner(); $('#martin').focus({ preventScroll: true }); return; }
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
