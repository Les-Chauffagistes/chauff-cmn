"""Consommateur des suppressions de compte publiées par auth-service (modèle pull).

Chaque service lance une boucle qui lit ses suppressions en attente, appelle son handler, puis
confirme. Nécessite `aiohttp` (extra `aiohttp`).

    consumer = DeletionConsumer(auth_url, token, delete_user_data)
    consumer.start()          # au démarrage de l'application
    await consumer.stop()     # à l'arrêt

Le handler reçoit le `user_id` (texte) et :
- retourne None une fois les données supprimées ou anonymisées (y compris s'il n'en avait aucune) ;
- retourne `Blocked("raison")` s'il ne peut pas le faire pour l'instant ;
- lève une exception en cas d'échec : rien n'est confirmé, la suppression reviendra au tour suivant.

Il doit être idempotent : il peut être rappelé pour un même compte, y compris par plusieurs
réplicas en même temps.
"""
import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from aiohttp import ClientSession, ClientTimeout

from chauff_cmn.logging import logger
from chauff_cmn.logging.aiohttp_client import create_traced_session
from chauff_cmn.models import PendingDeletions

__all__ = ["Blocked", "DeletionConsumer", "DeletionHandler"]

_MAX_REASON_LENGTH = 500


@dataclass(frozen=True)
class Blocked:
    reason: str


DeletionHandler = Callable[[str], Awaitable[Blocked | None]]


class DeletionConsumer:
    def __init__(
        self,
        auth_url: str,
        token: str,
        handler: DeletionHandler,
        *,
        interval_seconds: float = 300,
        session: ClientSession | None = None,
    ):
        self._url = auth_url.rstrip("/") + "/internal/deletions"
        self._headers = {"Authorization": f"Bearer {token}"}
        self._handler = handler
        self._interval = interval_seconds
        self._session = session
        self._owns_session = session is None
        self._task: asyncio.Task | None = None

    def _get_session(self) -> ClientSession:
        if self._session is None or self._session.closed:
            self._session = create_traced_session(timeout=ClientTimeout(total=30))
        return self._session

    async def run_once(self) -> int:
        """Traite les suppressions en attente ; renvoie le nombre confirmé « done »."""
        async with self._get_session().get(f"{self._url}/pending", headers=self._headers) as response:
            response.raise_for_status()
            pending = PendingDeletions.model_validate(await response.json())

        done = 0
        for deletion in pending.deletions:
            # Une suppression en échec ne doit pas retenir les suivantes.
            try:
                done += await self._process(deletion.user_id)
            except Exception:
                logger.exception("Échec de la suppression du compte {}", deletion.user_id)
        return done

    async def _process(self, user_id: str) -> bool:
        result = await self._handler(user_id)
        if result is None:
            body = {"status": "done"}
        elif isinstance(result, Blocked):
            body = {"status": "blocked", "reason": result.reason[:_MAX_REASON_LENGTH]}
        else:
            raise TypeError(f"Le handler doit retourner None ou Blocked, pas {type(result).__name__}")

        url = f"{self._url}/{user_id}/ack"
        async with self._get_session().post(url, json=body, headers=self._headers) as response:
            response.raise_for_status()

        if result is None:
            logger.info("Données du compte {} supprimées", user_id)
            return True
        logger.warning("Suppression du compte {} bloquée : {}", user_id, result.reason)
        return False

    async def run(self) -> None:
        while True:
            try:
                await self.run_once()
            except Exception:
                logger.exception("Impossible de lire les suppressions de compte en attente")
            await asyncio.sleep(self._interval)

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self.run())

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        if self._owns_session and self._session is not None:
            await self._session.close()
