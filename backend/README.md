# Backend Setup

## Prerequisites

- Node.js 22+ recommended
- Docker Desktop or Docker Engine

## 1. Start infrastructure

From [backend](/Users/zizhanliu/Documents/work/project/corpWiki/backend):

```bash
docker compose up -d
```

This starts:

- PostgreSQL with `pgvector`
- Redis

## 2. Configure environment

Copy [.env.example](/Users/zizhanliu/Documents/work/project/corpWiki/backend/.env.example) to `.env`.

Default local values:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5433/corpwiki"
PORT=3000
STORAGE_ROOT="./uploads"
REDIS_URL="redis://127.0.0.1:6379"
OPENAI_API_KEY=""
OPENAI_EMBEDDING_MODEL="text-embedding-3-small"
OPENAI_REWRITE_MODEL="gpt-4.1-mini"
```

## 3. Install dependencies

```bash
npm install
```

## 4. Generate Prisma client

```bash
npm run prisma:generate
```

## 5. Initialize database

```bash
npm run db:init
```

This will:

1. Apply Prisma migrations
2. Seed the default editor user

Created `analysis-jobs` and `rewrite-jobs` are automatically enqueued into Redis-backed BullMQ workers.

## 6. Start backend

```bash
npm run start:dev
```

The API will be available at:

```txt
http://localhost:3000/api
```

## Notes

- `start:dev` uses `node --watch -r ts-node/register` instead of `tsx watch`, because `tsx` breaks Nest constructor injection in this project.
- If `OPENAI_API_KEY` is not set, fragment embeddings fall back to deterministic local vectors.
- If `OPENAI_API_KEY` is not set, rewrite generation also falls back to a deterministic local rewrite path.
- PostgreSQL is exposed on `localhost:5433` to avoid conflicting with an existing local PostgreSQL on `5432`.
- `docker compose down` stops services.
- `docker compose down -v` also removes local PostgreSQL and Redis data.
