/** Calls to /ai-agent. Streaming uses fetch, because EventSource cannot send the bearer token. */
import { env } from "@/config/env";
import { api } from "@/services/api/client";
import { getScopeCompany, isSuperAdminRole } from "@/services/api/scope";
import { refreshSession, tokenStore } from "@/services/api/token-store";
import { parseSse } from "./sse";

/** A Super Admin's selected company; everyone else is scoped by the server from their token. */
export const scopeCompanyId = () => (isSuperAdminRole() ? getScopeCompany().id : "");

const options = (extra) => ({ orgId: scopeCompanyId() || undefined, ...extra });
const BASE = "/ai-agent";

export const agentApi = {
  list: (search) => api.get(`${BASE}/conversations`, options({ query: { search } })),
  create: () => api.post(`${BASE}/conversations`, {}, options()),
  get: (id) => api.get(`${BASE}/conversations/${id}`, options()),
  rename: (id, title) => api.patch(`${BASE}/conversations/${id}`, { title }, options()),
  remove: (id) => api.del(`${BASE}/conversations/${id}`, options()),
  feedback: (messageId, rating) =>
    api.post(`${BASE}/messages/${messageId}/feedback`, { rating }, options()),
};

export class AgentError extends Error {
  constructor(code, message, retryAfter = 0) {
    super(message);
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

const HTTP_ERRORS = {
  401: ["session", "Your session has expired. Please sign in again."],
  403: ["forbidden", "You do not have access to the assistant."],
  404: ["missing", "That conversation is no longer available."],
  409: ["busy", "Please wait for the current answer to finish."],
  429: ["rate_limited", "Too many questions. Please wait a moment."],
  503: ["not_configured", "The assistant is not set up yet. Ask your administrator."],
};

async function send(url, body, signal, retried = false) {
  const token = tokenStore.getAccess();
  const headers = { "Content-Type": "application/json", Accept: "text/event-stream" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (scopeCompanyId()) headers["X-Company-Id"] = scopeCompanyId();
  let response;
  try {
    response = await fetch(url, { method: "POST", headers, body, signal, credentials: "include" });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new AgentError("offline", "Could not reach the server. Check your connection.");
  }
  if (response.status === 401 && !retried && (await refreshSession(token)))
    return send(url, body, signal, true);
  if (!response.ok) {
    const [code, message] = HTTP_ERRORS[response.status] ?? ["failed", "Something went wrong."];
    const detail = (await response.json().catch(() => null))?.detail;
    throw new AgentError(
      code,
      response.status === 429 && typeof detail === "string" ? detail : message,
      Number(response.headers.get("Retry-After")) || 0,
    );
  }
  return response;
}

/**
 * Sends a question and reports each server event as it arrives.
 * @param {{ conversationId: string, content: string, screen: string, signal: AbortSignal,
 *   onEvent: (event: string, data: any) => void }} args
 */
export async function streamAnswer({ conversationId, content, screen, signal, onEvent }) {
  const response = await send(
    `${env.apiBaseUrl}${BASE}/conversations/${conversationId}/messages`,
    JSON.stringify({ content, screen }),
    signal,
  );
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { done, value } = await reader.read().catch((error) => {
      if (error?.name === "AbortError") throw error;
      return { done: true }; // the network dropped: reported below
    });
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { events, rest } = parseSse(buffer);
    buffer = rest;
    for (const { event, data } of events) {
      if (event === "done" || event === "error") finished = true;
      onEvent(event, data);
    }
  }
  if (!finished)
    throw new AgentError("offline", "The connection was lost before the answer ended.");
}
