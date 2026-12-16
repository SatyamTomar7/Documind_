# DocuMind Backend

The backend is an Express and PostgreSQL API for account management, document
uploads and processing, vector retrieval, grounded question answering, and
document-management workflows.

## Technology and source map

- **Runtime/API:** Node.js, TypeScript, Express 5
- **Database:** PostgreSQL, Drizzle ORM, and `pgvector`
- **Authentication:** bcrypt password hashing, short-lived JWT access tokens,
  and rotating opaque refresh tokens
- **Document processing:** PDF, TXT, and DOCX text extraction; chunking and
  embeddings; vector search and reranking
- **LLM providers:** Groq, Gemini, and OpenAI for generation; Cohere for reranking
- `src/server.ts` — middleware, route mounting, server lifecycle, and CORS
- `src/routes/` and `src/controllers/` — public HTTP API
- `src/validator/` and `src/middleware/` — request validation, auth, rate
  limiting, uploads, and errors
- `src/services/` — auth, document persistence/processing, retrieval, and chat
- `src/agents/`, `src/workflows/`, and `src/tools/` — document investigation,
  workflow summaries, and safe user-scoped document tools
- `src/db/schema.ts` and `drizzle/` — database schema and ordered migrations

## Requirements and setup

- Node.js 20+
- PostgreSQL with the `pgvector` extension available
- API keys for Gemini, OpenAI, Groq, and Cohere

From the `backend` directory:

```powershell
npm install
```

Create a local `.env` file and configure the variables below. Do not commit
`.env` or API keys.

```text
PORT=3000
DATABASE_URL=postgresql://user:password@localhost:5432/documind
JWT_SECRET=replace-with-a-long-random-secret
GEMINI_API_KEY=
OPENAI_API_KEY=
GROQ_API_KEY=
COHERE_API_KEY=
CORS_ORIGIN=http://localhost:5173
LLM_TIMEOUT_MS=20000
LLM_STREAM_TIMEOUT_MS=90000
DOCUMENT_CHUNK_SIZE=1000
DOCUMENT_CHUNK_OVERLAP=200
```

The four provider keys, `DATABASE_URL`, and `JWT_SECRET` are required at
startup. `PORT` defaults to `3000`; `LLM_TIMEOUT_MS`, `LLM_STREAM_TIMEOUT_MS`,
`DOCUMENT_CHUNK_SIZE`, and `DOCUMENT_CHUNK_OVERLAP` default to the values
shown above. `LLM_STREAM_TIMEOUT_MS` applies only to Gemini streaming requests.
Optional model overrides are `GEMINI_MODEL`, `OPENAI_MODEL`, and `GROQ_MODEL`.

Apply database migrations before using the API:

```powershell
npm run db:migrate
```

Start the API from the `backend` directory:

```powershell
npx tsx src/server.ts
```

The server listens at `http://localhost:3000`. Keep that terminal open while
using the API; stop the server with **Ctrl+C**.

## HTTP conventions

- Unless noted otherwise, request and response bodies use JSON.
- Protected routes require `Authorization: Bearer <access-token>`.
- Success responses using `ApiResponse` have this shape:

  ```json
  {
    "success": true,
    "statusCode": 200,
    "message": "Description",
    "data": {}
  }
  ```

- Conversation endpoints use `{ "success": true, "data": ... }` (some also
  include `message`). The health endpoint has its own small response.
- Error responses normally have
  `{ "success": false, "statusCode": 400, "message": "...", "data": null }`.
  Validation errors include structured validation details in `data`.
- Express CORS allows requests without an `Origin` header and browser origins
  listed in `CORS_ORIGIN`. Separate multiple allowed origins with commas; `*`
  allows any browser origin. If unset, browser origins are not allowed.

## API reference

### Health controller

| Method and path | Auth | Input | Result |
| --- | --- | --- | --- |
| `GET /health` | No | None | `200` with `{ "success": true, "message": "DocuMind API is running" }`. |

### User controller

| Method and path | Auth | Input | Result |
| --- | --- | --- | --- |
| `POST /users` | No | JSON `{ "name": string, "email": string, "password": string }`. Name is 2–100 characters; password is at least 8 characters. | `201`; `data` contains `id`, `name`, `email`, and `createdAt`. Passwords are bcrypt-hashed. |
| `GET /users/me` | Yes | None | `200`; current user's `id`, `name`, `email`, and `createdAt`. |

### Auth controller

| Method and path | Auth | Input | Result |
| --- | --- | --- | --- |
| `POST /auth/login` | No | JSON `{ "email": string, "password": string }`; password is at least 8 characters. | `200`; `data` contains `user`, `accessToken`, and `refreshToken`. Limited to 10 attempts per 15-minute window. |
| `POST /auth/refresh` | No | JSON `{ "refreshToken": string }`. | `200`; `data` contains a newly issued access token and rotated refresh token. |

Access tokens expire after 15 minutes. Refresh tokens expire after 7 days and
are stored hashed; a successful refresh revokes and replaces the old token.
Five consecutive invalid-password attempts temporarily lock an account for
15 minutes. A successful login resets the failed-attempt counter.

### Document controller

All document routes below require authentication.

| Method and path | Input | Result and behavior |
| --- | --- | --- |
| `POST /documents` | `multipart/form-data` with a `file` field. PDF, TXT, and DOCX are accepted; maximum size is 10 MB. | `201`; creates a document with `pending` status. The upload is checked against its declared type and file content. |
| `GET /fetchdoc?page=1&limit=20` | Optional `page` (integer ≥ 1) and `limit` (integer 1–100). Defaults are 1 and 20. | `200`; `data.documents` is the current user's newest-first page. `data.pagination` contains `page`, `limit`, `total`, and `totalPages`. |
| `GET /documents/:id` | Positive integer document ID. | `200`; document record, or `404` if it is not found for the current user. |
| `DELETE /documents/:id` | Positive integer document ID. | `200`; deletes the user's document and its uploaded file; `404` if not found. |
| `POST /documents/:id/process` | Positive integer document ID; no body. | `200`; `data.text` contains extracted, normalized document text. Processing extracts text, chunks it, generates embeddings, and stores content/chunks. |
| `POST /documents/:id/retry` | Positive integer document ID; no body. | `200`; retries processing and returns extracted text. Only documents in `failed` status can be retried; other statuses return `409`. |
| `GET /documents/:id/status` | Positive integer document ID. | `200`; `data` contains `id`, `originalName`, `status`, and `updatedAt`. |
| `POST /documents/:id/stream` | JSON `{ "question": string }`; question is 1–10,000 characters. | `200` Server-Sent Events (SSE). Emits `data: {"chunk":"..."}` events, then a `done` event with retrieval/source metadata; errors are emitted as `type: "error"`. |

Document statuses are `pending`, `processing`, `completed`, and `failed`.
Processing has a five-minute timeout. Failed extraction or embedding work marks
the document `failed`.

### Document workflow controller

| Method and path | Auth | Input | Result |
| --- | --- | --- | --- |
| `GET /documents/workflow` | Yes | None | `200`; `data` includes a generated summary, total count, and document arrays grouped into `failedDocuments`, `pendingDocuments`, `processingDocuments`, and `completedDocuments`. It also includes details (or per-item detail errors) for failed documents. If summary generation fails, a statistics-based summary is returned. |

### Document investigation controller

| Method and path | Auth | Input | Result |
| --- | --- | --- | --- |
| `POST /documents/investigate` | Yes | JSON `{ "goal": string }`; goal must be non-empty. | `200`; `data` contains `summary`, `findings`, `recommendations`, `documentsInvestigated`, and `toolsUsed`. The agent can inspect the authenticated user's document list, status, and metadata; it is instructed not to change or delete documents. |

### Conversation controller

All conversation routes require authentication.

| Method and path | Input | Result and behavior |
| --- | --- | --- |
| `POST /conversations` | JSON `{ "documentId": positive integer, "title"?: string }`; title is at most 255 characters. | `201`; creates a conversation for a document owned by the current user. Empty or omitted titles use `New Conversation`. |
| `GET /conversations` | None | `200`; current user's conversations, newest-updated first. |
| `GET /conversations/:id?limit=20&beforeId=...` | Positive integer conversation ID; optional `limit` 1–100 (default 20) and positive `beforeId`. | `200`; returns the conversation, messages, and pagination metadata (`limit`, `beforeId`, `hasMore`, `nextBeforeId`). Messages are ordered newest first. |
| `DELETE /conversations/:id` | Positive integer conversation ID. | `200`; `{ "success": true, "message": "Conversation deleted successfully" }`. |
| `POST /conversations/:id/messages` | JSON `{ "content": string }`; content is 1–10,000 characters. | `201`; stores and returns a user message only. |
| `POST /conversations/:id/messages/ask` | JSON `{ "content": string }`; content is 1–10,000 characters. | `201`; stores the user message, generates and stores an assistant reply, and returns `userMessage`, `assistantMessage`, `citations`, `sources`, and `grounded`. |

The non-streaming ask endpoint loads up to 10 prior completed conversation
messages for context. It may answer document count/list/status/metadata
questions using user-scoped document tools, or use retrieval-augmented
generation (RAG) over the conversation's document.

## Document intelligence pipeline

1. Uploads are stored under the backend `uploads` directory and recorded with
   the original name, MIME type, size, owner, and processing status.
2. PDF, TXT, and DOCX text is extracted and normalized.
3. Text is split into chunks using `DOCUMENT_CHUNK_SIZE` and
   `DOCUMENT_CHUNK_OVERLAP`.
4. Gemini `gemini-embedding-2` creates 1536-dimensional embeddings. Chunks and
   vectors are stored in PostgreSQL/`pgvector`.
5. RAG embeds a question, searches the selected user's document chunks using
   cosine distance (up to 10 candidates, distance threshold `0.3999`), then
   Cohere `rerank-v4.0-pro` selects up to five chunks.
6. Generated answers, question rewrites, workflow summaries, and document
   investigations try Groq first, then Gemini, then OpenAI when a provider
   fails. Answers remain grounded in retrieved context and citations are
   checked before being returned.
7. Streaming answers use the same Groq → Gemini → OpenAI order. Fallback is
   attempted only before the first text chunk reaches the client. Streaming
   emits inline source markers and source metadata. Gemini remains the
   embedding provider; embeddings do not use the text-generation fallback chain.

The document tools used by the workflows and LLM tool-calling support are
`getDocumentCount`, `listDocuments`, `getDocumentStatus`, and
`getDocumentDetails`. These tools operate in the authenticated user's scope.

## Data model

The Drizzle schema defines:

- `users` — account identity, password hash, role, and failed-login lockout
  fields.
- `refresh_tokens` — hashed refresh tokens, expiry, revocation, and rotation
  linkage.
- `documents` — owner, file metadata, processing status, and timestamps.
- `document_contents` — extracted normalized text, one row per document.
- `document_chunks` — ordered text chunks and 1536-dimensional vectors.
- `conversations` — owner, source document, title, and timestamps.
- `messages` — user/assistant content, status, and conversation relation.

Foreign-key cascades remove related database records when users/documents/
conversations are deleted. Uploaded files are stored on disk, not in the
database.

## Security and error handling

- Helmet security headers and configurable CORS are enabled.
- JWTs are validated and the user is reloaded from the database for protected
  requests.
- Login attempts are rate-limited; repeated invalid passwords trigger account
  lockout.
- Upload MIME type, file size, and file content are checked.
- LLM and document processing calls have configured timeouts.
- API errors are converted to JSON responses by the global error middleware.

## Tests and checks

From `backend`:

```powershell
npm test
npm run typecheck
```

The unit tests run without external LLM requests or database access. The
`npm run test:tool-calling` script is also available for the tool-calling
exercise under `scripts/`.
