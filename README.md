# Conductor | AI Agent Orchestration Platform

A local financial operations workbench for reviewing payment exceptions. A LangGraph workflow runs two checks in parallel, routes a case, drafts a handover and asks a reviewer for a verdict. A person makes the final decision. Nothing sends a payment, changes a ledger or contacts a supplier.

[Windows guide in Polish](START_PL.md) · [Workflow code](conductor/agents.py) · [Persistence](conductor/store.py) · [Tests](tests/test_flow.py)

## Run

On Windows with the Python launcher, double-click **start_windows.bat**. Alternatively use Python 3.12–3.14 and an active virtual environment at the project root.

```sh
python -m pip install -r requirements.txt
python -m conductor
```

Open the loopback address printed in the terminal if needed. Stop with Ctrl+C. Internet access is needed for the initial package installation. The default workflow runs without a language model.

## Reproduce an incident

1. Choose **Niedopłata i awaria**, then **Utwórz sprawę** and **Uruchom do decyzji**. Reconciliation records a PLN 1,840 shortfall on FV-408. The simulated account check fails once.
2. Restart the app. The latest committed state opens automatically. Choose the original run from the selector if necessary.
3. Choose **Ponów i kontynuuj**. Only the failed check is retried. The case routes to Rozliczenia at P2. The writer and critic complete, then the run pauses for human review.
4. Compare the draft with R1 and R2, enter a rationale and approve or reject. Download the version history as JSON. This path produces six versions from creation through decision.

## Orchestration

| Role | Output | Control |
| --- | --- | --- |
| Reconciliation | R1, signed invoice minus received | Integer minor units, one currency |
| Account check | R2, shared account flag | Supplied flag, optional simulated first failure |
| Router | Priority and team | P1 shared account, otherwise P2 amount mismatch or P3 matched |
| Writer | Draft and two fact references | Rule template or local Qwen structured output |
| Critic | OK or CHECK plus comment | Template checks or a separate model call |
| Human | Approval or rejection with rationale | CHECK blocks approval, both decisions close the run |

LangGraph branches to reconciliation and account checking, waits for both, then routes. A separate retry branch bypasses reconciliation. The app persists each completed stage in SQLite. An interrupted, uncommitted stage can run again. Model calls may repeat if requests overlap. A transaction checks the expected version before appending each snapshot. A stale write returns HTTP 409. Editing an open case discards its current findings and restarts analysis while retaining prior snapshots.

## Optional local AI

Start [Ollama](https://ollama.com/download/windows) and install **qwen2.5:3b** with **ollama pull qwen2.5:3b**. Enable **Autor i recenzent AI** before creating a case. The writer receives the two findings and team. The critic also receives the draft. Both roles use the same local model with separate prompts. Their errors can be correlated. Reference validation checks IDs only. Compare the content with the inputs before deciding.

If the model fails or returns invalid data, the step remains pending with a visible error. Retry or deliberately switch to rules by editing the case. The switch starts a new analysis.

## Verification

Run **python -m unittest -v** for offline tests covering the API, restart recovery, selective retries, version conflicts, competing decisions, routing and simulated model responses. Run **python -m tests.live** separately with Qwen installed. GitHub Actions targets Ubuntu with Python 3.12 and Windows with Python 3.14.

## Scope

Single-user prototype for fictional data. No authentication, external registry, live banking integration or autonomous payment actions. Approval is a local review record. The app stores unencrypted history at ~/.conductor24/runs.sqlite unless CONDUCTOR_DB overrides the path. JSON exports contain every version and review comment. The application appends events but the database is not tamper-proof. Creating a new run for the same invoice starts an independent simulation.
