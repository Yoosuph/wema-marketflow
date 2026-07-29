.PHONY: install backend-install frontend-install backend-dev frontend-dev test build

install: backend-install frontend-install

backend-install:
	python -m pip install -r backend/requirements.txt

frontend-install:
	cd frontend && pnpm install

backend-dev:
	cd backend && python -m uvicorn app.main:app --reload --port 8000

frontend-dev:
	cd frontend && pnpm dev

test:
	cd backend && python -u tests/run.py
	cd frontend && pnpm typecheck

build:
	cd frontend && pnpm build
