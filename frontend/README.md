# DocuMind Frontend

The frontend is a React single-page application for account registration and
login, managing uploaded documents, and asking questions in persistent
conversations. `frontend/` and `backend/` are sibling project folders.

## Technology and commands

- React 19, TypeScript, and Vite
- React Router for navigation and protected pages
- TanStack Query for API data and mutations
- Axios for JSON requests, with `fetch` for Server-Sent Event streams
- React Hook Form and Zod for client-side form validation
- Zustand for persisted auth state
- Tailwind CSS, Lucide icons, React Markdown, and Sonner for the interface

From the `frontend` directory:

```powershell
npm install
npm run dev
npm run build
npm run lint
npm run preview
```

The Vite development server typically uses `http://localhost:5173`. The
backend URL is configured with the Vite environment variable `VITE_API_URL`;
when it is unset, the frontend calls `http://localhost:3000`.

## Routes and pages

| Route | Access | Page |
| --- | --- | --- |
| `/` | Public redirect | Redirects to `/app`. |
| `/login` | Public | Email/password sign-in form. On success, returns to the originally requested protected route or `/app`. |
| `/register` | Public | Account creation form. On success, navigates to `/login`. |
| `/app` | Protected | API health, document workflow, and investigation controls. |
| `/app/documents` | Protected | Upload, list, process/retry, and delete documents. |
| `/documents/:id` | Protected | Quick Ask a document without saving the question to history. |
| `/app/documents/:id` | Protected alias | Same Quick Ask page within the app route. |
| `/app/conversations` | Protected | Create and select conversations, save questions and answers, and delete conversations. |
| Any unmatched path | Public | 404 page. |

The protected route checks for an access token. On startup, the app verifies
the current account with `GET /users/me`. The app shell has responsive
navigation links for Overview, Documents, and Conversations.

## Features

### Authentication

- Login validates email format and requires a password of at least 8
  characters.
- Registration validates a 2–100 character name, email, password length, and
  matching confirmation.
- Registration calls `POST /users`; the response does not contain tokens, so
  successful registration returns to the login page.
- Access token, refresh token, and user are stored in `localStorage`.
- The Axios request interceptor attaches the access token as a Bearer token.
- On a `401`, the response interceptor tries a single shared refresh request,
  updates both tokens, and retries the original request. If refresh fails, it
  clears local auth state.
- Zustand stores auth state. Local sign-out clears it; there is no logout
  endpoint.

### Documents

- Uploads PDF, TXT, and DOCX files; the page checks file extensions and the
  10 MB size limit before sending.
- Upload progress is displayed while `POST /documents` is in progress.
- A paginated document list is fetched from `GET /fetchdoc` (20 documents per
  page).
- Documents display name, ID, size, and processing status. Statuses use slate
  for pending, pulsing blue for processing, emerald for completed, and red for
  failed.
- Pending documents can be processed; failed documents can be retried; any
  listed document can be deleted.
- Status is polled every three seconds while a document is processing, stopping
  when it completes or fails.
- Quick Ask streams Markdown answers, can be stopped, and displays source
  metadata in a collapsible list. Its history is not saved.
- The page shows loading, empty, and error states.

### Conversations

- Lists conversations and creates one with a document ID and optional title.
- Selecting a conversation loads its messages in pages of 20, with a control
  to load older messages.
- Sends questions to `POST /conversations/:id/messages/ask`, so both the user
  message and generated answer are saved in conversation history.
- Assistant responses are rendered as Markdown.
- Supports deleting conversations.
- Shows input validation, loading states, and user-facing error messages.

## Frontend API calls

The API client uses `VITE_API_URL` or defaults to `http://localhost:3000`.
Ordinary JSON requests use Axios; document-question streaming uses `fetch` so
the response body can be read incrementally.

| User action | Request |
| --- | --- |
| API status | `GET /health` |
| Register | `POST /users` with `{ name, email, password }` |
| Load current account | `GET /users/me` |
| Sign in | `POST /auth/login` with `{ email, password }` |
| Refresh expired access token | `POST /auth/refresh` with `{ refreshToken }` |
| List documents | `GET /fetchdoc?page=...&limit=...` |
| Upload document | `POST /documents` multipart form data, field `file` |
| Load document | `GET /documents/:id` |
| Check processing status | `GET /documents/:id/status` |
| Process document | `POST /documents/:id/process` |
| Retry processing | `POST /documents/:id/retry` |
| Delete document | `DELETE /documents/:id` |
| Run document workflow | `GET /documents/workflow` |
| Investigate documents | `POST /documents/investigate` with `{ goal }` |
| List conversations | `GET /conversations` |
| Create conversation | `POST /conversations` with `{ documentId, title? }` |
| Load conversation/messages | `GET /conversations/:id?limit=...&beforeId=...` |
| Ask in a conversation | `POST /conversations/:id/messages/ask` with `{ content }` |
| Delete conversation | `DELETE /conversations/:id` |
| Stream a document question | `POST /documents/:id/stream` with `{ question }` and Bearer token |

## Client state and error handling

- TanStack Query is configured with a 30-second stale time, one retry, and no
  refetch-on-window-focus. Successful upload/process/retry/delete mutations
  invalidate the document list. Conversation changes invalidate the relevant
  list/detail queries.
- An application-level error boundary displays a refresh prompt if a React
  view throws.
- Pages show local loading, validation, and server error messages for their
  main workflows. Sonner displays mutation notifications.
- The API base URL and stored auth data are read by the shared client/auth
  modules under `src/lib/` and `src/features/auth/`.

## Source map

- `src/App.tsx` — providers and route definitions
- `src/pages/` — login, registration, overview, document list/detail,
  conversations, and not-found pages
- `src/components/` — app shell, protected route, and error boundary
- `src/features/auth/` — auth API and hooks
- `src/features/documents/` — document API, hooks, and types
- `src/features/conversations/` — conversation API, hooks, and types
- `src/store/` — Zustand auth state
- `src/api/` — health API
- `src/lib/` and `src/types/` — shared API client, query client, and API types
