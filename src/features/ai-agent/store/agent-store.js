/** Conversation state of the assistant panel. Kept in memory only: nothing is written to the browser. */
import { create } from "zustand";
import { agentApi, AgentError, scopeCompanyId, streamAnswer } from "../api/agent-api";

const empty = { conversationId: null, messages: [], busy: false, loading: false, error: null };
let controller = null;
let nextKey = 0;
let generation = 0; // changes on every reset, so a slow load cannot land in another chat
const key = () => `m${++nextKey}`;

const asError = (error) =>
  error instanceof AgentError
    ? { code: error.code, message: error.message, retryAfter: error.retryAfter }
    : error?.status === 401
      ? { code: "session", message: "Your session has expired. Please sign in again." }
      : { code: "failed", message: error?.detail || "Something went wrong." };

export const useAgentStore = create((set, get) => {
  /** Changes the answer being written. */
  const patch = (id, change) =>
    set((s) => ({ messages: s.messages.map((m) => (m.key === id ? { ...m, ...change(m) } : m)) }));

  const apply = (id) => (event, data) => {
    if (event === "text_delta") patch(id, (m) => ({ text: m.text + data.text }));
    else if (event === "text_reset") patch(id, () => ({ text: "" }));
    else if (event === "tool_start")
      patch(id, (m) => ({ steps: [...m.steps, { id: data.id, label: data.label }] }));
    else if (event === "tool_end")
      patch(id, (m) => ({
        steps: m.steps.map((s) => (s.id === data.id ? { ...s, ok: data.ok } : s)),
      }));
    else if (event === "chart") patch(id, (m) => ({ charts: [...m.charts, data] }));
    else if (event === "stats") patch(id, (m) => ({ stats: [...m.stats, ...data.stats] }));
    else if (event === "navigation") patch(id, (m) => ({ navigation: [...m.navigation, data] }));
    else if (event === "conversation") set({ conversationId: data.id });
    else if (event === "done")
      patch(id, () => ({
        id: data.message_id,
        status: data.cut_off ? "cut_off" : "done",
        sources: data.sources,
        at: new Date().toISOString(),
      }));
    else if (event === "error")
      patch(id, () => ({ status: "failed", error: { code: data.code, message: data.message } }));
  };

  return {
    ...empty,
    owner: null,

    /** Forget everything when another person, or another company, is now using the panel. */
    claim(userId) {
      const owner = `${userId}|${scopeCompanyId()}`;
      if (get().owner !== owner) get().reset(owner);
    },

    reset(owner = null) {
      generation += 1;
      controller?.abort();
      controller = null;
      set({ ...empty, owner });
    },

    newChat() {
      get().reset(get().owner);
    },

    async open(conversationId) {
      get().reset(get().owner);
      set({ loading: true });
      const mine = generation;
      try {
        const data = await agentApi.get(conversationId);
        if (mine !== generation) return;
        set({
          conversationId,
          loading: false,
          messages: data.messages.map((m) => ({
            steps: [],
            charts: [],
            stats: [],
            navigation: [],
            sources: [],
            ...m,
            key: key(),
            status: "done",
          })),
        });
      } catch (error) {
        if (mine === generation) set({ loading: false, error: asError(error) });
      }
    },

    async send(text, screen) {
      const content = text.trim();
      if (!content || get().busy) return;
      const answer = {
        key: key(),
        role: "assistant",
        text: "",
        status: "streaming",
        steps: [],
        charts: [],
        stats: [],
        navigation: [],
        sources: [],
        question: content,
      };
      const mine = new AbortController();
      controller = mine;
      set((s) => ({
        busy: true,
        error: null,
        messages: [...s.messages, { key: key(), role: "user", text: content }, answer],
      }));
      try {
        let { conversationId } = get();
        if (!conversationId) {
          conversationId = (await agentApi.create()).id;
          if (mine.signal.aborted) return;
          set({ conversationId });
        }
        await streamAnswer({
          conversationId,
          content,
          screen,
          signal: mine.signal,
          onEvent: (event, data) => !mine.signal.aborted && apply(answer.key)(event, data),
        });
      } catch (error) {
        if (error?.name !== "AbortError") {
          patch(answer.key, () => ({ status: "failed", error: asError(error) }));
          // deleted elsewhere: the next attempt starts a new conversation
          if (error?.code === "missing" && controller === mine) set({ conversationId: null });
        }
      } finally {
        if (controller === mine) {
          controller = null;
          set({ busy: false });
        }
      }
    },

    /** The server stops too, and does not keep an unfinished turn. */
    stop() {
      controller?.abort();
      controller = null;
      set((s) => ({
        busy: false,
        messages: s.messages.map((m) =>
          m.status === "streaming" ? { ...m, status: "stopped" } : m,
        ),
      }));
    },

    /** Drops the failed exchange and asks again. */
    retry(answerKey, screen) {
      const { messages, busy, send } = get();
      const index = messages.findIndex((m) => m.key === answerKey);
      if (busy || index < 1) return;
      const question = messages[index - 1].text;
      set({ messages: messages.filter((_, i) => i !== index && i !== index - 1) });
      send(question, screen);
    },
  };
});
