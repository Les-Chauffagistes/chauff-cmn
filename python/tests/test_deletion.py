import asyncio

import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer

from chauff_cmn.deletion import Blocked, DeletionConsumer

TOKEN = "t" * 32


@pytest.fixture
async def auth():
    """Faux auth-service."""
    state = {"pending": ["1", "2", "3"], "acks": [], "down": False}

    async def pending(request):
        if request.headers.get("Authorization") != f"Bearer {TOKEN}":
            return web.json_response({}, status=401)
        if state["down"]:
            return web.json_response({}, status=503)
        return web.json_response(
            {"deletions": [{"user_id": u, "requested_at": "2026-01-01T00:00:00+00:00"} for u in state["pending"]]}
        )

    async def ack(request):
        state["acks"].append((request.match_info["user_id"], await request.json()))
        return web.json_response({})

    app = web.Application()
    app.router.add_get("/internal/deletions/pending", pending)
    app.router.add_post("/internal/deletions/{user_id}/ack", ack)
    async with TestServer(app) as server:
        state["url"] = str(server.make_url("/"))
        yield state


async def test_acks_done_and_blocked_and_skips_failures(auth):
    async def handler(user_id):
        if user_id == "1":
            raise RuntimeError("base indisponible")
        if user_id == "2":
            return Blocked("x" * 600)

    consumer = DeletionConsumer(auth["url"], TOKEN, handler)

    assert await consumer.run_once() == 1
    assert auth["acks"] == [("2", {"status": "blocked", "reason": "x" * 500}), ("3", {"status": "done"})]
    await consumer.stop()


async def test_unexpected_handler_result_is_not_acknowledged(auth):
    async def handler(user_id):
        return False

    consumer = DeletionConsumer(auth["url"], TOKEN, handler)

    assert await consumer.run_once() == 0
    assert auth["acks"] == []
    await consumer.stop()


async def test_loop_survives_an_unavailable_auth_service(auth):
    auth["down"] = True
    handled = asyncio.Event()

    async def handler(user_id):
        handled.set()

    consumer = DeletionConsumer(auth["url"], TOKEN, handler, interval_seconds=0.01)
    consumer.start()
    await asyncio.sleep(0.05)
    auth["down"] = False

    await asyncio.wait_for(handled.wait(), 2)
    await consumer.stop()
