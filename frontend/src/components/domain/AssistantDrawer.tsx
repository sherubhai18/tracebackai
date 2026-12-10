import { useEffect, useState, type FormEvent } from 'react';
import { Bot, Send, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { Button } from '../ui/Primitives';
import { ErrorBanner } from '../ui/Feedback';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

const QUICK_PROMPTS = [
  'How do private verification clues work?',
  'Why is visual similarity marked unavailable?',
  'How do I improve candidate match accuracy?'
];

export function AssistantDrawer({
  open,
  onClose
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Hello! I am the TRACEBACK AI Assistant. Ask me about reporting lost or found items, writing strong private clues, understanding match breakdowns, or tracking verification and handover steps.'
    }
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const nextMessages: ChatMessage[] = [...messages, { role: 'user', text: trimmed }];
    setMessages(nextMessages);
    setInput('');
    setError(null);
    setSending(true);

    try {
      const res = await apiRequest<{ reply: string; model: string }>('/api/v1/assistant/chat', {
        method: 'POST',
        body: { messages: nextMessages }
      });
      setMessages((prev) => [...prev, { role: 'assistant', text: res.data.reply }]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to reach the TRACEBACK AI assistant right now.'
      );
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#241A3A]/30 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assistant-drawer-title"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#EAE4FA] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#EAE4FA] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F7F5FF] text-[#6D3BE8]">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h2 id="assistant-drawer-title" className="text-sm font-semibold text-[#241A3A]">
                TRACEBACK AI Assistant
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Powered by Gemini · Advisory guidance only
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Assistant"
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F7F5FF] hover:text-[#241A3A] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Messages */}
        <div
          role="log"
          aria-live="polite"
          aria-label="Conversation history"
          className="flex-1 space-y-3 overflow-y-auto px-5 py-4"
        >
          {messages.map((m, idx) => (
            <div
              key={`${m.role}-${idx}`}
              className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'ml-auto rounded-tr-sm bg-[#6D3BE8] text-white'
                  : 'rounded-tl-sm border border-[#EAE4FA] bg-[#F7F5FF] text-[#241A3A]'
              }`}
            >
              {m.text}
            </div>
          ))}

          {sending && (
            <div className="max-w-[75%] rounded-2xl rounded-tl-sm border border-[#EAE4FA] bg-[#F7F5FF] px-4 py-3 text-xs text-[#475569]">
              Thinking with Gemini...
            </div>
          )}

          {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
        </div>

        {/* Quick prompts */}
        {messages.length <= 2 && (
          <div className="border-t border-[#EAE4FA] bg-[#FAFAFC] px-5 py-2.5">
            <p className="mb-2 flex items-center gap-1 text-[11px] font-medium text-[#64748B]">
              <Sparkles className="h-3 w-3 text-[#6D3BE8]" /> Suggested questions
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendMessage(q)}
                  className="rounded-lg border border-[#EAE4FA] bg-white px-2.5 py-1 text-[11px] font-medium text-[#241A3A] hover:border-[#6D3BE8]/40 hover:bg-[#F7F5FF] cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-[#EAE4FA] px-4 py-3"
        >
          <input
            type="text"
            aria-label="Ask the TRACEBACK AI Assistant"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about reporting, matches, or verification..."
            className="h-10 flex-1 rounded-xl border border-[#EAE4FA] px-3.5 text-sm text-[#241A3A] focus:border-[#6D3BE8] focus:outline-none"
          />
          <Button
            type="submit"
            size="sm"
            aria-label="Send message"
            loading={sending}
            disabled={!input.trim()}
          >
            <Send className="h-3.5 w-3.5" />
          </Button>
        </form>
      </div>
    </div>
  );
}
