/**
 * Cartograph error catalog (docs/REQUIREMENTS.md §9). Shared by the app, the REST API,
 * the remote MCP and the local CLI/MCP so every failure has the same code everywhere.
 */

export const ERRORS = {
  AUTH_REQUIRED: { status: 401, retryable: false, message: "You need to sign in.", hint: "Create a token in Settings → API tokens and set CARTOGRAPH_TOKEN, or sign in again." },
  TOKEN_INVALID: { status: 401, retryable: false, message: "This API token isn't valid.", hint: "Check you copied the whole token (it starts with cgt_), or create a new one." },
  TOKEN_REVOKED: { status: 401, retryable: false, message: "This API token was revoked.", hint: "Create a new token in Settings → API tokens." },
  TOKEN_EXPIRED: { status: 401, retryable: false, message: "This API token expired.", hint: "Create a new token in Settings → API tokens." },
  FORBIDDEN: { status: 403, retryable: false, message: "You don't have access to do this.", hint: "Ask a project owner for editor access." },
  PROJECT_NOT_FOUND: { status: 404, retryable: false, message: "Project not found.", hint: "List your projects with list_projects, or check the id." },
  PROJECT_ARCHIVED: { status: 409, retryable: false, message: "This project is archived, so it's read-only.", hint: "Unarchive it in the project settings." },
  MAP_NOT_FOUND: { status: 404, retryable: false, message: "Map not found.", hint: "It may have been deleted. List maps with list_maps." },
  SCREEN_NOT_FOUND: { status: 404, retryable: false, message: "Screen not found.", hint: "It may have been deleted by someone else." },
  VALIDATION_FAILED: { status: 400, retryable: false, message: "Some fields aren't valid.", hint: "See details for each field." },
  SPEC_INVALID: { status: 400, retryable: false, message: "cartograph.json has problems.", hint: "Fix each path listed in details and run validate again." },
  PAYLOAD_TOO_LARGE: { status: 413, retryable: false, message: "The request is too large.", hint: "Send images through request_capture_upload, not inline." },
  LIMIT_REACHED: { status: 409, retryable: false, message: "You reached a limit.", hint: "See details for the limit." },
  CONFLICT: { status: 409, retryable: false, message: "That already exists.", hint: "See details." },
  LAST_OWNER: { status: 409, retryable: false, message: "A project needs at least one owner.", hint: "Make someone else an owner first." },
  SYNC_IN_PROGRESS: { status: 409, retryable: true, message: "Another sync is running on this map.", hint: "Wait for it to finish (locks expire after 10 minutes)." },
  RATE_LIMITED: { status: 429, retryable: true, message: "Too many requests.", hint: "Wait and try again." },
  REPO_NOT_ACCESSIBLE: { status: 400, retryable: false, message: "Can't read the repository folder.", hint: "Open the repo in your agent or pass root with a path it can read." },
  ROUTES_NOT_FOUND: { status: 400, retryable: false, message: "No routes found in this folder.", hint: "Point root at the app folder, or write cartograph.json by hand." },
  FRAMEWORK_UNSUPPORTED: { status: 400, retryable: false, message: "This framework isn't detected automatically.", hint: "Write cartograph.json by hand; capture and sync still work." },
  BASE_URL_UNREACHABLE: { status: 400, retryable: true, message: "The app isn't responding at baseUrl.", hint: "Start the dev server (for example npm run dev) and check the port." },
  PLAYWRIGHT_MISSING: { status: 400, retryable: false, message: "Playwright's browser isn't installed.", hint: "Run: npx playwright install chromium" },
  CAPTURE_TIMEOUT: { status: 400, retryable: true, message: "The screen took too long to load.", hint: "Raise timeoutMs or add a waitFor step." },
  CAPTURE_FAILED: { status: 400, retryable: true, message: "No screen could be captured.", hint: "Check baseUrl and the setup steps; see each screen's error." },
  SETUP_STEP_FAILED: { status: 400, retryable: false, message: "A setup step failed.", hint: "Check the selector in the step named in details." },
  AUTH_REQUIRED_SITE: { status: 400, retryable: false, message: "Every page redirects to a login page.", hint: "Add a setup step or auth.storageState so the crawler is signed in." },
  LOW_COVERAGE: { status: 200, retryable: false, message: "The crawl found very few pages.", hint: "Apps that navigate with click handlers hide links; map it from the repo instead." },
  UPLOAD_FAILED: { status: 502, retryable: true, message: "A capture couldn't be uploaded.", hint: "Run sync again; captures are kept locally in .cartograph/runs." },
  NETWORK_ERROR: { status: 503, retryable: true, message: "Can't reach Cartograph.", hint: "Check your connection and CARTOGRAPH_URL." },
  NOT_FOUND: { status: 404, retryable: false, message: "Not found.", hint: "Check the id or link." },
  INTERNAL: { status: 500, retryable: true, message: "Something went wrong on our side.", hint: "Try again. If it keeps happening, share the error id." },
} as const;

export type ErrorCode = keyof typeof ERRORS;

export interface ErrorBody {
  code: ErrorCode;
  message: string;
  hint: string;
  retryable: boolean;
  details?: unknown;
}

export class CartographError extends Error {
  readonly code: ErrorCode;
  readonly hint: string;
  readonly retryable: boolean;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, opts: { message?: string; hint?: string; details?: unknown } = {}) {
    const base = ERRORS[code];
    super(opts.message ?? base.message);
    this.name = "CartographError";
    this.code = code;
    this.hint = opts.hint ?? base.hint;
    this.retryable = base.retryable;
    this.status = base.status;
    this.details = opts.details;
  }

  toJSON(): ErrorBody {
    return { code: this.code, message: this.message, hint: this.hint, retryable: this.retryable, ...(this.details === undefined ? {} : { details: this.details }) };
  }
}

export const isCartographError = (e: unknown): e is CartographError => e instanceof CartographError;

/** Rebuild a typed error from a JSON body (client side of the API). */
export function fromBody(body: unknown, fallbackStatus = 500): CartographError {
  const b = body as Partial<ErrorBody> | null;
  if (b && typeof b.code === "string" && b.code in ERRORS) {
    return new CartographError(b.code as ErrorCode, { message: b.message, hint: b.hint, details: b.details });
  }
  return new CartographError(fallbackStatus >= 500 ? "INTERNAL" : "VALIDATION_FAILED", { details: body });
}
