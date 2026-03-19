import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

const STORAGE_KEY = "mmcb-chat-state-v1";
const PROFILE_STORAGE_KEY = "mmcb-profile-v1";
const THEME_STORAGE_KEY = "mmcb-theme-v1";
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:3001";
const BOT_NAME = "Gen AI";
const BOT_SHORT_NAME = "G";

const fallbackModelOptions = [
  { id: "meta-llama/Llama-3.1-8B-Instruct", label: "Llama 3.1", chip: "General" },
  { id: "Qwen/Qwen2.5-Coder-32B-Instruct:featherless-ai", label: "Qwen Coder", chip: "Coding" },
  { id: "deepseek-ai/DeepSeek-R1:novita", label: "DeepSeek R1", chip: "Reasoning" },
  { id: "openai/gpt-oss-120b:cerebras", label: "gpt-oss-120b", chip: "Large" },
];

const starterPrompts = [
  "Summarize this product roadmap into five key points.",
  "Help me plan a launch strategy for the next 30 days.",
  "Debug a React component that keeps rerendering.",
  "Write a concise client update email with clear next steps.",
];

function createChat(modelId = fallbackModelOptions[0].id) {
  return {
    id: crypto.randomUUID(),
    title: "New chat",
    model: modelId,
    systemPrompt: "You are a helpful, accurate assistant.",
    messages: [],
    updatedAt: Date.now(),
  };
}

function createDefaultProfile() {
  return {
    name: "Sarah",
    email: "sarah@example.com",
  };
}

function formatTime(value) {
  return new Intl.DateTimeFormat("en", {
    hour: "numeric",
    minute: "2-digit",
  }).format(value);
}

function formatThreadTitle(value) {
  if (!value?.trim()) {
    return "New chat";
  }

  return value.length > 34 ? `${value.slice(0, 34)}...` : value;
}

function getInitialTheme() {
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  if (savedTheme === "light" || savedTheme === "dark") {
    return savedTheme;
  }

  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function App() {
  const [logoFailed, setLogoFailed] = useState(false);
  const [theme, setTheme] = useState(getInitialTheme);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [profile, setProfile] = useState(() => {
    const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!saved) {
      return createDefaultProfile();
    }

    try {
      return { ...createDefaultProfile(), ...JSON.parse(saved) };
    } catch {
      return createDefaultProfile();
    }
  });
  const [draftProfile, setDraftProfile] = useState(profile);
  const [modelOptions, setModelOptions] = useState(fallbackModelOptions);
  const [chats, setChats] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      return [createChat()];
    }

    try {
      const parsed = JSON.parse(saved);
      return parsed.length ? parsed : [createChat()];
    } catch {
      return [createChat()];
    }
  });
  const [activeChatId, setActiveChatId] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      return null;
    }

    try {
      return JSON.parse(saved)?.[0]?.id || null;
    } catch {
      return null;
    }
  });
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const conversationPanelRef = useRef(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
  }, [chats]);

  useEffect(() => {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  }, [profile]);

  useEffect(() => {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    setDraftProfile(profile);
  }, [profile, isAccountOpen]);

  useEffect(() => {
    async function loadModels() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/models`);
        const payload = await response.json();
        if (!response.ok || !Array.isArray(payload.models) || !payload.models.length) {
          return;
        }

        const mappedModels = payload.models.map((model) => ({
          id: model.id,
          label: model.label,
          chip: model.provider || "Model",
        }));
        setModelOptions(mappedModels);

        setChats((currentChats) =>
          currentChats.map((chat) => {
            const modelExists = mappedModels.some((model) => model.id === chat.model);
            return modelExists ? chat : { ...chat, model: mappedModels[0].id };
          }),
        );
      } catch {
        // Keep fallback models when the server is unavailable.
      }
    }

    loadModels();
  }, []);

  useEffect(() => {
    if (!activeChatId && chats[0]?.id) {
      setActiveChatId(chats[0].id);
    }
  }, [activeChatId, chats]);

  useEffect(() => {
    if (!conversationPanelRef.current) {
      return;
    }

    conversationPanelRef.current.scrollTop = conversationPanelRef.current.scrollHeight;
  }, [activeChatId, chats, isSending]);

  const activeChat = chats.find((chat) => chat.id === activeChatId) || chats[0];
  const activeModelLabel =
    modelOptions.find((model) => model.id === activeChat?.model)?.label || "Model";
  const profileInitial = useMemo(
    () => (profile.name?.trim()?.charAt(0) || "S").toUpperCase(),
    [profile.name],
  );

  function updateChatById(chatId, updater) {
    setChats((currentChats) =>
      currentChats.map((chat) => {
        if (chat.id !== chatId) {
          return chat;
        }

        const nextChat = updater(chat);
        return { ...nextChat, updatedAt: Date.now() };
      }),
    );
  }

  function handleNewChat() {
    const nextChat = createChat(modelOptions[0]?.id || fallbackModelOptions[0].id);
    setChats((currentChats) => [nextChat, ...currentChats]);
    setActiveChatId(nextChat.id);
    setDraft("");
    setError("");
  }

  function handleDeleteChat(chatId) {
    setChats((currentChats) => {
      const filtered = currentChats.filter((chat) => chat.id !== chatId);
      const nextChats = filtered.length ? filtered : [createChat(modelOptions[0]?.id)];
      setActiveChatId((currentActiveChatId) => {
        if (currentActiveChatId !== chatId) {
          return currentActiveChatId;
        }

        return nextChats[0].id;
      });
      return nextChats;
    });
  }

  function handleClearChats() {
    const nextChat = createChat(modelOptions[0]?.id || fallbackModelOptions[0].id);
    setChats([nextChat]);
    setActiveChatId(nextChat.id);
    setDraft("");
    setError("");
    setIsAccountOpen(false);
  }

  function handleSaveProfile() {
    setProfile({
      name: draftProfile.name.trim() || createDefaultProfile().name,
      email: draftProfile.email.trim() || createDefaultProfile().email,
    });
    setIsAccountOpen(false);
  }

  async function submitMessage(prefilledText) {
    const content = (prefilledText ?? draft).trim();
    if (!content || !activeChat || isSending) {
      return;
    }

    const chatId = activeChat.id;
    const modelId = activeChat.model;
    const systemPrompt = activeChat.systemPrompt;

    setIsSending(true);
    setError("");

    const userMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content,
      createdAt: Date.now(),
    };

    const optimisticMessages = [...activeChat.messages, userMessage];

    updateChatById(chatId, (chat) => ({
      ...chat,
      title: chat.messages.length ? chat.title : content.slice(0, 32),
      messages: optimisticMessages,
    }));

    setDraft("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: modelId,
          systemPrompt,
          messages: optimisticMessages.map((message) => ({
            role: message.role,
            content: message.content,
          })),
        }),
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "The assistant could not answer.");
      }

      updateChatById(chatId, (chat) => ({
        ...chat,
        messages: [
          ...chat.messages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: payload.outputText || "No text returned.",
            createdAt: Date.now(),
          },
        ],
      }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Something went wrong.");
    } finally {
      setIsSending(false);
    }
  }

  function handleComposerKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitMessage();
    }
  }

  return (
    <div className="desktop-shell" data-theme={theme}>
      <div className="window-frame">
        <header className="window-bar">
          <div className="traffic-lights" aria-hidden="true">
            <span className="traffic-light traffic-light--red"></span>
            <span className="traffic-light traffic-light--yellow"></span>
            <span className="traffic-light traffic-light--green"></span>
          </div>
          <div className="window-title">{BOT_NAME}</div>
          <div className="window-actions">
            <button
              type="button"
              className="theme-toggle"
              onClick={() => setTheme((currentTheme) => (currentTheme === "dark" ? "light" : "dark"))}
            >
              {theme === "dark" ? "Light" : "Dark"}
            </button>
            <button type="button" className="window-user" onClick={() => setIsAccountOpen(true)}>
              {profileInitial}
            </button>
          </div>
        </header>

        <div className="shell">
          <aside className="sidebar">
            <div className="brand">
              {logoFailed ? (
                <div className="brand-mark" aria-hidden="true">
                  <span className="brand-mark-ring"></span>
                  <span className="brand-mark-core">
                    <span></span>
                    <span></span>
                    <span></span>
                    <span></span>
                    <span></span>
                    <span></span>
                  </span>
                  <span className="brand-mark-spark brand-mark-spark--one"></span>
                  <span className="brand-mark-spark brand-mark-spark--two"></span>
                  <span className="brand-mark-spark brand-mark-spark--three"></span>
                </div>
              ) : (
                <img
                  className="brand-logo-image"
                  src="/images/logo.png"
                  alt={`${BOT_NAME} logo`}
                  onError={() => setLogoFailed(true)}
                />
              )}
              <div>
                <p className="brand-label">{BOT_NAME}</p>
              </div>
            </div>

            <button type="button" className="new-chat-button" onClick={handleNewChat}>
              New Chat
            </button>

            <div className="sidebar-section">
              <p className="sidebar-heading">Recent Conversations</p>
              <div className="thread-list">
                {chats
                  .slice()
                  .sort((a, b) => b.updatedAt - a.updatedAt)
                  .map((chat) => (
                    <article
                      key={chat.id}
                      className={`thread-card ${chat.id === activeChat?.id ? "thread-card--active" : ""}`}
                    >
                      <button
                        type="button"
                        className="thread-card-main"
                        onClick={() => setActiveChatId(chat.id)}
                      >
                        <span className="thread-title">{formatThreadTitle(chat.title)}</span>
                        <small>{chat.messages.length || 0} messages</small>
                      </button>
                      <button
                        type="button"
                        className="thread-delete"
                        onClick={() => handleDeleteChat(chat.id)}
                        aria-label={`Delete ${chat.title || "thread"}`}
                      >
                        x
                      </button>
                    </article>
                  ))}
              </div>
            </div>

            <div className="sidebar-footer">
              <button type="button" className="sidebar-profile" onClick={() => setIsAccountOpen(true)}>
                <div className="profile-avatar">{profileInitial}</div>
                <div>
                  <strong>{profile.name}</strong>
                  <span>Account</span>
                </div>
              </button>
            </div>
          </aside>

          <main className="workspace">
            <section className="workspace-top">
              <div className="workspace-title">
                <h2>{activeChat?.title || "New chat"}</h2>
                <p>{activeModelLabel}</p>
              </div>

              <div className="top-actions">
                <label>
                  <span>Model</span>
                  <select
                    value={activeChat?.model || modelOptions[0]?.id || ""}
                    onChange={(event) =>
                      updateChatById(activeChat.id, (chat) => ({ ...chat, model: event.target.value }))
                    }
                  >
                    {modelOptions.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            <section ref={conversationPanelRef} className="conversation-panel">
              <div className="conversation-stack">
                {!activeChat?.messages.length ? (
                  <>
                    <article className="message message--assistant message--intro">
                      <div className="message-avatar">{BOT_SHORT_NAME}</div>
                      <div className="message-content">
                        <div className="message-bubble">
                          Hello! I&apos;m {BOT_NAME}, your AI assistant. How can I help you today?
                        </div>
                        <div className="message-meta">{formatTime(Date.now())}</div>
                      </div>
                    </article>

                    <div className="starter-grid">
                      {starterPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          className="starter-card"
                          onClick={() => submitMessage(prompt)}
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  activeChat.messages.map((message) => (
                    <article key={message.id} className={`message message--${message.role}`}>
                      {message.role === "assistant" ? (
                        <div className="message-avatar">{BOT_SHORT_NAME}</div>
                      ) : null}
                      <div className="message-content">
                        <div className="message-bubble">{message.content}</div>
                        <div className="message-meta">
                          {message.role === "assistant" ? BOT_NAME : "You"} · {formatTime(message.createdAt || activeChat.updatedAt)}
                        </div>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>

            <section className="composer-wrap">
              <label className="system-prompt">
                <span>System prompt</span>
                <textarea
                  value={activeChat?.systemPrompt || ""}
                  onChange={(event) =>
                    updateChatById(activeChat.id, (chat) => ({
                      ...chat,
                      systemPrompt: event.target.value,
                    }))
                  }
                  rows="2"
                />
              </label>

              <div className="composer">
                {error ? <div className="error-banner">{error}</div> : null}
                <div className="composer-inner">
                  <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Type your message here..."
                    rows="3"
                  />
                  <div className="composer-actions">
                    <span>Enter to send</span>
                    <button type="button" onClick={() => submitMessage()} disabled={isSending}>
                      {isSending ? "Thinking..." : "Send"}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </main>
        </div>

        {isAccountOpen ? (
          <div className="account-layer" role="dialog" aria-modal="true" aria-label="Account settings">
            <button
              type="button"
              className="account-backdrop"
              onClick={() => setIsAccountOpen(false)}
              aria-label="Close account panel"
            ></button>
            <aside className="account-panel">
              <div className="account-panel__header">
                <div>
                  <p className="account-panel__eyebrow">Profile</p>
                  <h3>Account Settings</h3>
                </div>
                <button type="button" className="account-close" onClick={() => setIsAccountOpen(false)}>
                  Close
                </button>
              </div>

              <div className="account-card">
                <div className="account-avatar">{profileInitial}</div>
                <div>
                  <strong>{profile.name}</strong>
                  <p>{profile.email}</p>
                </div>
              </div>

              <label className="account-field">
                <span>Name</span>
                <input
                  value={draftProfile.name}
                  onChange={(event) =>
                    setDraftProfile((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="Your name"
                />
              </label>

              <label className="account-field">
                <span>Email</span>
                <input
                  value={draftProfile.email}
                  onChange={(event) =>
                    setDraftProfile((current) => ({ ...current, email: event.target.value }))
                  }
                  placeholder="you@example.com"
                />
              </label>

              <label className="account-field">
                <span>Theme</span>
                <select value={theme} onChange={(event) => setTheme(event.target.value)}>
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                </select>
              </label>

              <div className="account-actions">
                <button type="button" className="secondary-button" onClick={handleClearChats}>
                  Clear Chats
                </button>
                <button type="button" className="primary-button" onClick={handleSaveProfile}>
                  Save Profile
                </button>
              </div>
            </aside>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default App;
