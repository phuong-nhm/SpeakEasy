# Repository Guidelines

## Project Structure & Module Organization

- `EnglishLearningApp/`: .NET 9 ASP.NET Core/ABP backend. Business logic lives in `Services/`, API endpoints in `Controllers/`, contracts in `Dtos/`, persistence in `Data/`, `Entities/`, and `Migrations/`, and static assets in `wwwroot/`.
- `frontend/`: Next.js/React/TypeScript application. Routes live in `src/app/`, feature modules in `src/features/`, shared UI in `src/components/`, and static assets in `public/`. Follow `frontend/AGENTS.md` for additional frontend instructions.
- `english-agent/`: FastAPI/LangGraph service, with agents in `app/agents/`, endpoints in `app/routes/`, MCP integration in `mcp_server.py`, and guardrails in `guardrails_config.py`.
- `load-test/`: k6 performance and rate-limit scenarios. `.github/workflows/` contains service-specific CI/CD pipelines.

## Build, Test, and Development Commands

Run commands from the repository root unless a directory is specified.

- `dotnet restore EnglishLearningApp.sln` and `dotnet build EnglishLearningApp.sln --configuration Release`: restore dependencies and compile the backend.
- `dotnet run --project EnglishLearningApp`: start the API.
- In `frontend/`, run `npm ci`, then `npm run dev` for development; use `npm run lint` and `npm run build` before submitting changes.
- In `english-agent/`, activate a virtual environment, run `pip install -r requirements.txt`, then `uvicorn app.main:app --reload` (requires Uvicorn installed).
- In `english-agent/`, run `flake8 . --select=E9,F63,F7,F82 --exclude=venv,.git,__pycache__` to reproduce CI's blocking Python checks; install Flake8 separately.

## Coding Style & Naming Conventions

Match surrounding code: four-space indentation for C# and Python, two spaces for TypeScript/TSX. Use PascalCase for C# types/methods and React components, camelCase for JavaScript variables/hooks, and snake_case for Python functions/modules. Frontend ESLint uses Next.js Core Web Vitals and TypeScript rules. Python CI also reports advisory complexity and line-length checks (127 characters).

## Testing Guidelines

No dedicated unit-test suites or coverage targets are currently configured. Backend CI invokes `dotnet test EnglishLearningApp.sln`; frontend validation uses lint/build. Run `k6 run load-test/test.js` or `k6 run load-test/ratelimit-test.js` with suitable `API_URL`, `TOKEN`, and fixture IDs supplied through `-e`. Use a development environment. Describe manual checks for affected learning, authentication, or agent flows in the PR.

## Commit & Pull Request Guidelines

Recent commits use short messages such as `fix lint` and `test k6`; no strict prefix convention is established. Write concise, descriptive commit subjects. PRs should explain behavior changes, link relevant issues, list validation performed, include screenshots for UI changes, and identify migration or configuration requirements.

## Security & Configuration

Keep credentials in local environment files or backend `appsettings.secrets.json`. Never commit tokens, API keys, certificates, generated build output, or virtual environments. Preserve authorization and confirmation checks when changing agent tools.
