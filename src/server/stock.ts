/**
 * Contrôle centralisé du stock.
 *
 * - verifierStockDisponible : lecture seule, indique si la quantité demandée est disponible.
 * - refuserSiStockInsuffisant : à appeler AVANT toute écriture ; répond 409 STOCK_INSUFFISANT
 *   et renvoie true si une ligne dépasse le stock (le handler doit alors faire `return`).
 * - decrementerStock : retire du stock sans jamais passer sous zéro (lève StockInsuffisantError).
 *   C'est le dernier filet de sécurité : le contrôle préalable doit déjà avoir refusé la demande.
 *
 * Option STOCK_NEGATIF_AUTORISE=true : désactive le blocage (désactivé par défaut).
 */
import type { Response } from 'express';
import { store } from './store.ts';

const EPSILON = 1e-6;

export const STOCK_NEGATIF_AUTORISE =
  String(process.env.STOCK_NEGATIF_AUTORISE || '').toLowerCase() === 'true';

export interface DemandeStock {
  produitId: number;
  quantite: number;
}

export interface CorpsStockInsuffisant {
  detail: string;
  code: 'STOCK_INSUFFISANT';
  produitId: number;
  designation: string;
  disponible: number;
  demande: number;
  /** 'camion' lorsqu'il s'agit du stock embarqué d'un vendeur. */
  lieu?: 'camion';
}

export class StockInsuffisantError extends Error {
  readonly code = 'STOCK_INSUFFISANT' as const;
  constructor(
    readonly produitId: number,
    readonly designation: string,
    readonly disponible: number,
    readonly demande: number,
    readonly lieu?: 'camion'
  ) {
    super(
      `Stock insuffisant${lieu === 'camion' ? ' (stock camion)' : ''} pour « ${designation} » : ` +
        `disponible ${disponible}, demandé ${demande}.`
    );
    this.name = 'StockInsuffisantError';
  }

  toJSON(): CorpsStockInsuffisant {
    return {
      detail: this.message,
      code: this.code,
      produitId: this.produitId,
      designation: this.designation,
      disponible: this.disponible,
      demande: this.demande,
      ...(this.lieu ? { lieu: this.lieu } : {}),
    };
  }
}

const arrondir = (n: number) => Number(n.toFixed(4));

/** Stock disponible pour un produit (0 si produit inconnu). */
export function stockDe(produitId: number): number {
  return store.produits.find((p) => p.id === produitId)?.stock_actuel ?? 0;
}

/**
 * Indique si `quantite` est disponible pour `produitId`.
 * `restitue` = quantité qui va être remise en stock par la même opération
 * (ex. ancienne ligne d'un bon qu'on modifie).
 */
export function verifierStockDisponible(
  produitId: number,
  quantite: number,
  restitue = 0
): { ok: boolean; disponible: number } {
  const disponible = arrondir(stockDe(produitId) + restitue);
  const ok = STOCK_NEGATIF_AUTORISE || disponible + EPSILON >= quantite;
  return { ok, disponible };
}

function agreger(demandes: DemandeStock[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const d of demandes) {
    if (!Number.isFinite(d.quantite) || d.quantite <= 0) continue;
    m.set(d.produitId, arrondir((m.get(d.produitId) || 0) + d.quantite));
  }
  return m;
}

/**
 * Première rupture parmi les demandes (cumulées par produit), ou null.
 * `restitutions` : quantités remises en stock par la même opération.
 */
export function premiereRuptureStock(
  demandes: DemandeStock[],
  restitutions: DemandeStock[] = []
): StockInsuffisantError | null {
  if (STOCK_NEGATIF_AUTORISE) return null;
  const dem = agreger(demandes);
  const rest = agreger(restitutions);
  for (const [produitId, demande] of dem) {
    const { ok, disponible } = verifierStockDisponible(
      produitId,
      demande,
      rest.get(produitId) || 0
    );
    if (!ok) {
      const designation =
        store.produits.find((p) => p.id === produitId)?.designation ?? `#${produitId}`;
      return new StockInsuffisantError(produitId, designation, disponible, demande);
    }
  }
  return null;
}

/**
 * Contrôle préalable d'un handler. À appeler avant toute écriture.
 * Répond 409 et renvoie true si le stock est insuffisant (le handler doit `return`).
 */
export function refuserSiStockInsuffisant(
  res: Response,
  demandes: DemandeStock[],
  restitutions: DemandeStock[] = []
): boolean {
  const rupture = premiereRuptureStock(demandes, restitutions);
  if (!rupture) return false;
  res.status(409).json(rupture.toJSON());
  return true;
}

/**
 * Retire `quantite` du stock d'un produit sans jamais passer sous zéro.
 * Lève StockInsuffisantError (rien n'est modifié) si le stock ne suffit pas.
 */
export function decrementerStock(
  produit: { id: number; designation: string; stock_actuel: number },
  quantite: number
): { avant: number; apres: number } {
  const avant = produit.stock_actuel;
  const apres = arrondir(avant - quantite);
  if (!STOCK_NEGATIF_AUTORISE && apres < -EPSILON) {
    throw new StockInsuffisantError(produit.id, produit.designation, avant, quantite);
  }
  // Seul un arrondi flottant infime (> -EPSILON) peut arriver ici sous zéro : on le ramène à 0.
  produit.stock_actuel = !STOCK_NEGATIF_AUTORISE && apres < 0 ? 0 : apres;
  return { avant, apres: produit.stock_actuel };
}

type StockCamion = {
  produit_id: number;
  quantite_colis: number;
  quantite_pieces: number;
};

/** Contrôle préalable du stock embarqué : renvoie la première rupture ou null. */
export function ruptureStockCamion(
  lignes: { sc: StockCamion | undefined; colis: number; pieces: number }[]
): StockInsuffisantError | null {
  for (const { sc, colis, pieces } of lignes) {
    if (!sc) continue; // pas de ligne camion : rien à retirer
    const prod = store.produits.find((p) => p.id === sc.produit_id);
    const nom = prod?.designation ?? `#${sc.produit_id}`;
    if (sc.quantite_pieces + EPSILON < pieces) {
      return new StockInsuffisantError(sc.produit_id, nom, sc.quantite_pieces, pieces, 'camion');
    }
    if (sc.quantite_colis + EPSILON < colis) {
      return new StockInsuffisantError(sc.produit_id, nom, sc.quantite_colis, colis, 'camion');
    }
  }
  return null;
}

/** Retire du stock camion sans passer sous zéro (lève StockInsuffisantError). */
export function decrementerStockCamion(
  sc: StockCamion,
  champ: 'quantite_colis' | 'quantite_pieces',
  quantite: number
): void {
  const apres = Number((sc[champ] - quantite).toFixed(2));
  if (apres < -EPSILON) {
    const nom = store.produits.find((p) => p.id === sc.produit_id)?.designation ?? `#${sc.produit_id}`;
    throw new StockInsuffisantError(sc.produit_id, nom, sc[champ], quantite, 'camion');
  }
  sc[champ] = apres < 0 ? 0 : apres;
}
