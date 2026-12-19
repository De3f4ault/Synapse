# Synapse Caching Architecture

Synapse uses a custom, high-performance caching architecture optimized for persistence, ease of deployment, and advanced semantic lookup.

---

## 1. Core Cache Client: `PgCacheClient`

To simplify operational dependencies (eliminating the need for a separate Redis cluster), Synapse implements a custom caching layer backed by PostgreSQL:

* **File Location:** [`app/services/cache/pg_cache.py`](file:///home/de3f4ault/Desktop/Projects/synapse/backend/app/services/cache/pg_cache.py)
* **Storage Engine:** Backed by the PostgreSQL `kv_store` **`UNLOGGED`** table. `UNLOGGED` tables do not write transactions to the Write-Ahead Log (WAL), giving them write performance that closely rivals Redis while retaining data persistence across backend restarts.
* **API Compatibility:** The client exposes a standard async Redis-like interface:
  * `get(key, default)` / `set(key, value, ex=ttl_seconds)`
  * `delete(*keys)`
  * `increment(key, amount)` / `decrement(key, amount)`
  * `expire(key, seconds)` / `ttl(key)`
  * `keys(pattern)` (converts Redis-style globs like `*` into SQL `LIKE` syntax)
  * `flushdb()` / `ping()`

---

## 2. RAG Caching Layers

Caching in the RAG pipeline is managed by the `PgRagCacheManager` ([`app/core/ai/rag/caching/cache_manager.py`](file:///home/de3f4ault/Desktop/Projects/synapse/backend/app/core/ai/rag/caching/cache_manager.py)):

### Standard Cache Keys
* **Embedding Cache (`rag:embedding:<hash>`)**: Caches text embedding vectors from models (TTL: 24 hours).
* **Query Cache (`rag:query:<hash>`)**: Caches exact search queries and their responses (TTL: 1 hour).
* **Retrieval Cache (`rag:retrieval:<key>`)**: Caches raw vector/hybrid search results (TTL: 30 minutes).

### Semantic Query Cache (PGVector-based)
Instead of relying strictly on exact-match query caches, Synapse implements a **Semantic Query Cache** stored in `developer_schema.rag_semantic_cache` using PGVector:

* **Matching Logic:** When a user issues a RAG search, the system encodes the query and performs a cosine distance query against previously cached queries in PostgreSQL:
  ```sql
  SELECT id, cached_result
  FROM developer_schema.rag_semantic_cache
  WHERE user_id     = :user_id
    AND source_type = :source_type
    AND expires_at  > NOW()
    AND 1 - (embedding <=> CAST(:emb AS vector)) >= 0.92
  ORDER BY embedding <=> CAST(:emb AS vector)
  LIMIT 1;
  ```
* **Similarity Threshold:** Default is set to `0.92` (92% semantic meaning overlap). Near-miss matches bypass Qdrant and the reranking/LLM pipelines completely, serving the result instantly.
