import os
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

import httpx

from conductor import store
from conductor.agents import Case, Critique, Draft
from conductor.api import app


def sample(**changes):
    values = {
        "invoice": "FV-408",
        "currency": "PLN",
        "expected": 984000,
        "received": 800000,
        "shared": False,
    }
    return Case(**{**values, **changes})


class Tests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        env = patch.dict(os.environ, CONDUCTOR_DB=str(Path(d.name) / "test.sqlite"))
        env.start()
        self.addCleanup(env.stop)

    def start(self, **changes):
        return store.create(sample(**changes))["run"]

    def test_restart(self):
        key = self.start(fail_once=True)
        a = store.advance(key, 1, True)
        self.assertEqual(a["state"]["phase"], "retry")
        subprocess.run(
            [
                sys.executable,
                "-c",
                "from conductor import store; import sys; store.advance(sys.argv[1],2,True)",
                key,
            ],
            check=True,
            timeout=60,
        )
        rows = store.history(key)
        self.assertEqual(
            [r["state"]["phase"] for r in rows],
            ["analysis", "retry", "draft", "critique", "review"],
        )
        self.assertEqual(
            rows[-1]["state"]["reconciliation"], a["state"]["reconciliation"]
        )
        self.assertEqual(rows[-1]["state"]["risk"]["attempt"], 2)

    def test_retry(self):
        key = self.start(fail_once=True)
        store.step(key, 1)
        with patch("conductor.agents.pln", side_effect=AssertionError):
            r = store.step(key, 2)
        self.assertEqual(r["state"]["routing"]["priority"], "P2")
        self.assertEqual(r["state"]["reconciliation"]["diff"], 184000)

    def test_priorities(self):
        for args, priority in [
            ({"shared": True}, "P1"),
            ({"received": 984000}, "P3"),
            ({"received": 985000}, "P2"),
        ]:
            s = store.advance(self.start(**args), 1, True)["state"]
            self.assertEqual(s["routing"]["priority"], priority)
            self.assertEqual(s["phase"], "review")
            self.assertNotIn("decision", s)

    def test_race(self):
        key = self.start()
        v = store.advance(key, 1, True)["version"]

        def commit(action):
            try:
                store.decide(key, v, action, "Review complete")
            except store.Conflict:
                return False
            return True

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sum(pool.map(commit, ["approved", "rejected"])), 1)
        self.assertEqual(len(store.history(key)), v + 1)

    def test_revision(self):
        key = self.start()
        v = store.advance(key, 1, True)["version"]
        result = store.revise(key, v, sample(received=984000))
        self.assertNotIn("draft", result["state"])
        with self.assertRaises(store.Conflict):
            store.decide(key, v, "approved", "old")
        self.assertEqual(
            store.advance(key, v + 1, True)["state"]["routing"]["priority"], "P3"
        )

    def test_decision(self):
        key = self.start()
        with self.assertRaises(store.Conflict):
            store.decide(key, 1, "approved", "early")
        v = store.advance(key, 1, True)["version"]
        with self.assertRaises(ValueError):
            store.decide(key, v, "approved", " ")
        store.decide(key, v, "approved", "OK")
        with self.assertRaises(store.Conflict):
            store.revise(key, v + 1, sample(shared=True))

    def test_model_retry(self):
        key = self.start(ai=True)
        with patch("conductor.agents.llm", side_effect=httpx.ConnectError("offline")):
            s = store.advance(key, 1, True)
        self.assertEqual(s["state"]["phase"], "draft")
        self.assertIn("error", s["state"])
        with patch(
            "conductor.agents.llm",
            side_effect=[
                Draft(text="Test message", refs=["R1", "R2"]),
                Critique(verdict="CHECK", comment="Incomplete evidence"),
            ],
        ):
            r = store.advance(key, s["version"], True)
        self.assertNotIn("error", r["state"])
        with self.assertRaises(store.Conflict):
            store.decide(key, r["version"], "approved", "ok")
        store.decide(key, r["version"], "rejected", "Incomplete")

    def test_references(self):
        with patch(
            "conductor.agents.llm",
            return_value=Draft(text="Test message", refs=["R1", "R1"]),
        ):
            result = store.advance(self.start(ai=True), 1, True)
        self.assertIn("error", result["state"])
        self.assertNotIn("draft", result["state"])

    async def test_api(self):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://localhost"
        ) as client:
            self.assertEqual((await client.post("/runs", json={})).status_code, 403)
            client.headers["x-conductor"] = "1"
            self.assertEqual(
                (await client.post("/runs", json={"invoice": "bad"})).status_code, 422
            )
            data = (await client.post("/runs", json=sample().model_dump())).json()
            url = "/runs/" + data["run"]
            self.assertEqual(
                (
                    await client.post(url, json={"action": "run", "version": 1})
                ).status_code,
                200,
            )
            self.assertEqual(
                (
                    await client.post(
                        url,
                        json={"action": "approved", "version": 1, "comment": "stale"},
                    )
                ).status_code,
                409,
            )
            self.assertEqual(len((await client.get(url)).json()), 4)
