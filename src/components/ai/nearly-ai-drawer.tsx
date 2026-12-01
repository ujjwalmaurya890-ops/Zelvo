"use client";

import React, { useState } from "react";
import { Mic, MicOff, Send, Sparkles, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { GlassPanel } from "@/components/ui/liquid-glass";
import { useLocale } from "@/components/providers/locale-provider";
import type { UserLocationState } from "@/types/nearly";

export function ZelvoAiDrawer({
  location,
  open: controlledOpen,
  onOpenChange,
}: {
  location: UserLocationState;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { locale } = useLocale();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [messages, setMessages] = useState<
    Array<{ role: "user" | "assistant"; text: string }>
  >([]);

  const sendMessage = async (textToSend?: string) => {
    const query = (textToSend ?? input).trim();
    if (!query || loading) return;

    setMessages((prev) => [...prev, { role: "user", text: query }]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: query,
          locale,
          lat: location.coords.lat,
          lng: location.coords.lng,
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.reply || data.error || "Unable to reach ZELVO AI.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: "Network error reaching ZELVO AI." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoiceInput = () => {
    if (typeof window === "undefined") return;
    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Voice recognition is not supported in this browser.",
        },
      ]);
      return;
    }

    const recognition = new SpeechRecognition() as {
      lang: string;
      interimResults: boolean;
      onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };

    recognition.lang = locale === "hi" ? "hi-IN" : "en-IN";
    recognition.interimResults = false;
    setListening(true);

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setInput(transcript);
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open ZELVO AI Assistant"
        className="fixed bottom-20 left-4 z-30 sm:bottom-6 sm:left-6 flex items-center gap-2 rounded-full bg-gradient-to-r from-[#5795FF] to-[#A99BFF] px-4 py-3 text-xs font-semibold text-white shadow-lg hover:opacity-95 transition-opacity"
      >
        <Sparkles className="h-4 w-4" />
        <span>ZELVO AI</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            className="fixed bottom-4 left-4 right-4 z-50 sm:left-6 sm:right-auto sm:w-[400px]"
          >
            <GlassPanel radius="xl" className="flex h-[480px] flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="h-4 w-4 text-[#A99BFF]" />
                  <span>ZELVO AI</span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close ZELVO AI"
                  className="rounded-full p-1 hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
                {messages.length === 0 && (
                  <div className="space-y-2 text-[var(--text-secondary)]">
                    <p>Ask in English, Hindi, or Hinglish:</p>
                    {[
                      "Malviya Nagar mein achhe cafes dikhao",
                      "2 km ke andar vegetarian restaurants batao",
                      "Find a birthday cake shop near C-Scheme",
                    ].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => sendMessage(sample)}
                        className="block w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-left hover:border-[#5795FF] transition-colors"
                      >
                        &ldquo;{sample}&rdquo;
                      </button>
                    ))}
                  </div>
                )}

                {messages.map((m, i) => (
                  <div
                    key={i}
                    className={`rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                      m.role === "user"
                        ? "ml-8 bg-[#5795FF] text-white"
                        : "mr-8 border border-[var(--border-subtle)] bg-[var(--bg-primary)]/60"
                    }`}
                  >
                    {m.text}
                  </div>
                ))}

                {loading && (
                  <div className="text-[var(--text-secondary)] italic">
                    Searching verified Jaipur data...
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className="flex items-center gap-2 border-t border-[var(--border-subtle)] p-3"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask ZELVO AI..."
                  maxLength={600}
                  className="flex-1 bg-transparent text-xs focus:outline-none"
                />
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  aria-label="Voice input"
                  className={`rounded-full p-1.5 transition-colors ${
                    listening
                      ? "bg-red-500/20 text-red-400 animate-pulse"
                      : "text-[var(--text-secondary)] hover:text-[#64DDB2]"
                  }`}
                >
                  {listening ? (
                    <MicOff className="h-4 w-4" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="submit"
                  aria-label="Send message"
                  className="rounded-full bg-[#5795FF] p-2 text-white hover:bg-[#4785EE]"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </GlassPanel>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export const NearlyAiDrawer = ZelvoAiDrawer;
