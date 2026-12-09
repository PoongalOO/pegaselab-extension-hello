import { ErreurPegase, pegase, type BarreJoueur } from '@pegase/extension-sdk';
import { normaliser, reponseJuste, type Carte } from '../modele.js';

/**
 * Joueur d'un parcours de cartes publié (version 1.2.0), affiché par le lecteur de Pégase sans connexion : les cartes
 * une à une, la réponse vérifiée, le score envoyé à Pégase (pseudo facultatif) à chaque carte puis à la fin.
 *
 * Barre d'actions de l'hôte (version 1.3.0, Pégase 1.61.0), exemple pour les autres extensions : quand le contexte
 * l'annonce (contexte.barre), le joueur déclare ses actions (joueur.barre.definir) et ouvre sa propre fenêtre quand
 * le joueur en touche une (joueur.barre.surAction). Ici : « Accueil » pendant les cartes (fenêtre : continuer ou
 * recommencer) et le statut « carte/total · points ». Hôte plus ancien : rien ne change.
 */
const p = pegase();
const zone = document.querySelector('main') as HTMLElement;

function el<K extends keyof HTMLElementTagNameMap>(balise: K, texte = '', classe = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(balise);
  if (texte) element.textContent = texte;
  if (classe) element.className = classe;
  return element;
}

const contexte = await p.demarrer();
p.ajusterHauteur();
let cartes: Carte[] = [];
try {
  const parcours = await p.parcours.lire();
  cartes = normaliser(parcours.contenu).cartes;
  p.titre(parcours.titre);
} catch (erreur) {
  zone.replaceChildren(el('p', erreur instanceof ErreurPegase ? erreur.message : 'Parcours introuvable.', 'alerte'));
  throw erreur;
}

let pseudo = '';
let bonnes = 0;
const questions = cartes.filter((c) => c.question.trim() !== '').length;
/** écran affiché : accueil, rang de la carte, ou fin */
let ecran: 'accueil' | number | 'fin' = 'accueil';
let fenetre: HTMLElement | null = null;

/** Barre de l'hôte, envoyée seulement quand elle change ; refus (hôte ancien, page d'auteur) sans effet */
let barreEnvoyee = '';
function majBarre(): void {
  if (!contexte.barre) return;
  const enCours = typeof ecran === 'number';
  const barre: BarreJoueur = {
    actions: enCours ? [{ id: 'accueil', courante: fenetre !== null }] : [],
    ...(enCours || ecran === 'fin' ? {
      statut: `${enCours ? (ecran as number) + 1 : cartes.length}/${cartes.length}${questions ? ` · ${bonnes} pt${bonnes > 1 ? 's' : ''}` : ''}`,
    } : {}),
  };
  const json = JSON.stringify(barre);
  if (json === barreEnvoyee) return;
  barreEnvoyee = json;
  p.joueur.barre.definir(barre).catch(() => { barreEnvoyee = ''; });
}

/** Fenêtre de l'accueil (action « Accueil ») : reste de la page inerte, Échap pour fermer */
function ouvrirAccueil(): void {
  if (fenetre || typeof ecran !== 'number') return;
  const reprendre = el('button', 'Continuer', 'principal');
  reprendre.type = 'button';
  reprendre.addEventListener('click', fermerAccueil);
  const recommencer = el('button', 'Recommencer', 'secondaire');
  recommencer.type = 'button';
  recommencer.addEventListener('click', () => { fermerAccueil(); bonnes = 0; carte(0); });
  const titre = el('h2', 'Accueil');
  titre.id = 'titre-fenetre';
  const actions = el('div', '', 'actions');
  actions.append(reprendre, recommencer);
  const boite = el('div', '', 'fenetre-contenu');
  boite.append(titre, el('p', `${cartes.length} carte${cartes.length > 1 ? 's' : ''}${questions ? `, dont ${questions} à question` : ''}. Vous en êtes à la carte ${ecran + 1}.`), actions);
  fenetre = el('div', '', 'fenetre');
  fenetre.setAttribute('role', 'dialog');
  fenetre.setAttribute('aria-modal', 'true');
  fenetre.setAttribute('aria-labelledby', 'titre-fenetre');
  fenetre.append(boite);
  zone.inert = true;
  document.body.append(fenetre);
  reprendre.focus();
  majBarre();
}

function fermerAccueil(): void {
  if (!fenetre) return;
  fenetre.remove();
  fenetre = null;
  zone.inert = false;
  majBarre();
}

if (contexte.barre) {
  p.joueur.barre.surAction((id) => {
    if (id !== 'accueil') return;
    if (fenetre) fermerAccueil(); else ouvrirAccueil();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') fermerAccueil(); });
}

async function envoyer(termine: boolean): Promise<void> {
  try {
    await p.resultats.enregistrer({ score: bonnes, termine, pseudo, details: { bonnes, questions, cartes: cartes.length } });
  } catch {
    // résultat non enregistré (réseau) : la partie continue
  }
}

function accueil(): void {
  const champ = el('input');
  champ.id = 'pseudo';
  champ.type = 'text';
  champ.maxLength = 40;
  champ.autocomplete = 'off';
  const label = el('label', 'Votre pseudo (facultatif)');
  label.htmlFor = 'pseudo';
  const commencer = el('button', 'Commencer', 'principal');
  commencer.type = 'button';
  commencer.addEventListener('click', () => {
    pseudo = champ.value.trim();
    p.resultats.enregistrer({ score: 0, termine: false, pseudo }).catch(() => null);
    carte(0);
  });
  zone.replaceChildren(
    el('p', `${cartes.length} carte${cartes.length > 1 ? 's' : ''}${questions ? `, dont ${questions} à question` : ''}.`),
    label, champ, el('p'), commencer,
  );
  if (cartes.length === 0) {
    zone.replaceChildren(el('p', 'Ce parcours ne contient encore aucune carte.'));
  }
  ecran = 'accueil';
  majBarre();
}

function carte(i: number): void {
  const c = cartes[i];
  if (!c) {
    fin();
    return;
  }
  const bloc = el('section', '', 'carte-bloc');
  bloc.append(el('p', `Carte ${i + 1} sur ${cartes.length}`, 'discret'), el('h2', c.titre));
  if (c.image) {
    const image = el('img', '', 'carte-image');
    image.alt = `Illustration : ${c.titre}`;
    bloc.append(image);
    p.fichiers.adresse(c.image).then((adresse) => { image.src = adresse; }).catch(() => image.remove());
  }
  if (c.texte) bloc.append(el('p', c.texte));
  const suivant = el('button', i + 1 < cartes.length ? 'Carte suivante' : 'Terminer', 'principal');
  suivant.type = 'button';
  suivant.addEventListener('click', () => carte(i + 1));
  if (c.question.trim() !== '') {
    const formulaire = el('form');
    const id = `reponse-${i}`;
    const label = el('label', c.question);
    label.htmlFor = id;
    const champ = el('input');
    champ.id = id;
    champ.type = 'text';
    champ.autocomplete = 'off';
    const valider = el('button', 'Valider', 'secondaire');
    valider.type = 'submit';
    const verdict = el('p', '', 'discret');
    verdict.setAttribute('role', 'status');
    formulaire.append(label, champ, valider, verdict);
    suivant.hidden = true;
    formulaire.addEventListener('submit', async (evenement) => {
      evenement.preventDefault();
      const juste = reponseJuste(c.reponse, champ.value);
      if (juste) bonnes++;
      verdict.textContent = juste ? 'Bonne réponse !' : `La réponse était : ${c.reponse}`;
      verdict.className = juste ? 'succes' : 'alerte';
      champ.disabled = true;
      valider.hidden = true;
      suivant.hidden = false;
      suivant.focus();
      majBarre();
      await envoyer(false);
    });
    bloc.append(formulaire);
  }
  bloc.append(suivant);
  zone.replaceChildren(bloc);
  ecran = i;
  majBarre();
}

function fin(): void {
  envoyer(true);
  const rejouer = el('button', 'Rejouer', 'secondaire');
  rejouer.type = 'button';
  rejouer.addEventListener('click', () => { bonnes = 0; carte(0); });
  zone.replaceChildren(
    el('h2', 'Parcours terminé'),
    el('p', questions ? `${pseudo ? pseudo + ', vous' : 'Vous'} avez trouvé ${bonnes} réponse${bonnes > 1 ? 's' : ''} sur ${questions}.` : 'Merci d\'avoir parcouru ces cartes.'),
    rejouer,
  );
  ecran = 'fin';
  majBarre();
}

accueil();
