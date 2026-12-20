"""Optional local Qwen integration smoke test with disposable data."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory

from conductor import store
from conductor.agents import Case

if __name__ == "__main__":
    with TemporaryDirectory() as d:
        os.environ["CONDUCTOR_DB"] = str(Path(d) / "live.sqlite")
        case = Case(
            invoice="FV-408",
            currency="PLN",
            expected=984000,
            received=800000,
            shared=False,
            ai=True,
        )
        run = store.create(case)
        state = store.advance(run["run"], 1, True)["state"]
        print(state)
        if state["phase"] != "review" or "decision" in state:
            raise SystemExit("Check Ollama and Qwen output.")
        print("Review stage reached. Verify the draft manually.")
