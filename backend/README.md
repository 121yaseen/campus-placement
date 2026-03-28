# Placement LiveKit Worker

Repo-local backend worker for `placement-tutor` interview sessions.

## What it does

- joins LiveKit rooms created by `placement-cell-web`
- reads `sessionType` / `sessionConfig` metadata from the participant token
- runs a LiveKit `STT -> LLM -> TTS` voice pipeline using Azure OpenAI deployments
- captures committed conversation turns from the agent session
- writes `placement.interview_turns`, `placement.interview_reports`, `placement.readiness_snapshots`, and final session status updates directly into the local placement schema

## Install

```bash
cd /Users/muhammedyaseen/Development/placement-tutor
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
```

## Configure

Copy [`backend/.env.example`](/Users/muhammedyaseen/Development/placement-tutor/backend/.env.example) to `backend/.env` and fill in the required values.

The Azure OpenAI values expected by this worker are:

- `AZURE_OPENAI_ENDPOINT`
- `AZURE_OPENAI_API_KEY`
- `OPENAI_API_VERSION`
- `AZURE_OPENAI_STT_DEPLOYMENT`
- `AZURE_OPENAI_LLM_DEPLOYMENT`
- `AZURE_OPENAI_TTS_DEPLOYMENT`

## Run

```bash
cd /Users/muhammedyaseen/Development/placement-tutor/backend
source ../.venv/bin/activate
python -m src.main
```

## Notes

- The worker expects the placement database migrations in [`database/migrations`](/Users/muhammedyaseen/Development/placement-tutor/database/migrations) to be applied first.
- The current app-side contract uses `sessionType=campus_interview`; the worker resolves the actual interview behavior from the session row and role code in the database.
- If report synthesis fails after transcript capture, the worker stores a conservative fallback report instead of leaving the session permanently in `processing`.
