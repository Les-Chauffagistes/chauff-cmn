/**
 * Consommateur des suppressions de compte publiées par auth-service (modèle pull).
 *
 * Le handler reçoit le `userId` et :
 * - ne retourne rien une fois les données supprimées ou anonymisées (même s'il n'en avait aucune) ;
 * - retourne `{ blocked: "raison" }` s'il ne peut pas le faire pour l'instant ;
 * - lève une erreur en cas d'échec : rien n'est confirmé, la suppression reviendra au tour suivant.
 *
 * Il doit être idempotent : il peut être rappelé pour un même compte, y compris par plusieurs
 * réplicas en même temps.
 */
import { logger } from "../logging";
import { tracedFetch } from "../logging/fetch";
import type { components } from "../models/schema";

type PendingDeletions = components["schemas"]["PendingDeletions"];
type DeletionAck = components["schemas"]["DeletionAck"];

export type DeletionResult = void | { blocked: string };
export type DeletionHandler = (userId: string) => Promise<DeletionResult>;

export interface DeletionConsumerOptions {
  authUrl: string;
  token: string;
  handler: DeletionHandler;
  intervalMs?: number;
}

const MAX_REASON_LENGTH = 500;
const TIMEOUT_MS = 30_000;

export function createDeletionConsumer({ authUrl, token, handler, intervalMs = 300_000 }: DeletionConsumerOptions) {
  const base = `${authUrl.replace(/\/+$/, "")}/internal/deletions`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;

  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const response = await tracedFetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`${response.status} sur ${url}`);
    return response;
  }

  async function processOne(userId: string): Promise<boolean> {
    const result = await handler(userId);
    const ack: DeletionAck = result
      ? { status: "blocked", reason: result.blocked.slice(0, MAX_REASON_LENGTH) }
      : { status: "done" };
    await call(`${base}/${encodeURIComponent(userId)}/ack`, { method: "POST", body: JSON.stringify(ack) });
    if (result) {
      logger.warn(`Suppression du compte ${userId} bloquée : ${result.blocked}`);
      return false;
    }
    logger.info(`Données du compte ${userId} supprimées`);
    return true;
  }

  /** Traite les suppressions en attente ; renvoie le nombre confirmé « done ». */
  async function runOnce(): Promise<number> {
    const { deletions } = (await (await call(`${base}/pending`)).json()) as PendingDeletions;
    let done = 0;
    for (const { user_id } of deletions) {
      // Une suppression en échec ne doit pas retenir les suivantes.
      try {
        if (await processOne(user_id)) done++;
      } catch (error) {
        logger.error(`Échec de la suppression du compte ${user_id}`, error);
      }
    }
    return done;
  }

  // setTimeout chaîné plutôt que setInterval : deux passes ne se chevauchent jamais.
  async function loop(): Promise<void> {
    try {
      await runOnce();
    } catch (error) {
      logger.error("Impossible de lire les suppressions de compte en attente", error);
    }
    if (running) timer = setTimeout(loop, intervalMs);
  }

  return {
    runOnce,
    start(): void {
      if (running) return;
      running = true;
      void loop();
    },
    stop(): void {
      running = false;
      clearTimeout(timer);
    },
  };
}
