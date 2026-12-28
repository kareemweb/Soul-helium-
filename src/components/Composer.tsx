import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Mic, Square } from "lucide-react";
import type { Attachment } from "../lib/types";
import { cn } from "../utils/cn";

export interface ComposerHandle {
  focus: () => void;
}

interface Props {
  generating: boolean;
  isEmpty?: boolean;
  onSend: (text: string, attachments: Attachment[]) => boolean | void;
  onStop: () => void;
  handleRef?: Ref<ComposerHandle>;
}

interface Burst {
  id: number;
  parts: { dx: number; dy: number; size: number; hue: string; delay: number }[];
}
interface Ripple {
  id: number;
  x: number;
  y: number;
}

const PROMPT_HINTS = [
  "Ask anything — I'm here to help…",
  "Explain quantum computing simply",
  "Write a Python function that counts word frequency",
  "Plan a calm 3-day trip to Kyoto",
  "Brainstorm names for a new product",
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SpeechRec: any = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;

function useTypingPlaceholder(active: boolean, prompts: string[]): { text: string; fullPrompt: string } {
  const [promptIndex, setPromptIndex] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [deleting, setDeleting] = useState(false);

  const reducedMotion =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const fullPrompt = prompts[promptIndex] ?? prompts[0];

  useEffect(() => {
    if (!active || reducedMotion) return;

    let timer: ReturnType<typeof setTimeout>;
    if (!deleting && charCount < fullPrompt.length) {
      timer = setTimeout(() => setCharCount((c) => c + 1), 38);
    } else if (!deleting && charCount === fullPrompt.length) {
      timer = setTimeout(() => setDeleting(true), 2200);
    } else if (deleting && charCount > 0) {
      timer = setTimeout(() => setCharCount((c) => c - 1), 18);
    } else {
      timer = setTimeout(() => {
        setDeleting(false);
        setPromptIndex((i) => (i + 1) % prompts.length);
      }, 240);
    }

    return () => clearTimeout(timer);
  }, [active, reducedMotion, deleting, charCount, fullPrompt, prompts.length]);

  if (reducedMotion || !active) {
    return { text: prompts[0], fullPrompt: prompts[0] };
  }

  return {
    text: fullPrompt.slice(0, charCount),
    fullPrompt,
  };
}

export default function Composer({ generating, isEmpty = false, onSend, onStop, handleRef }: Props) {
  const [value, setValue] = useState("");
  const [listening, setListening] = useState(false);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const baseRef = useRef("");
  const uid = useRef(0);

  const { text: typingHint, fullPrompt } = useTypingPlaceholder(isEmpty && !value && !listening, PROMPT_HINTS);

  useImperativeHandle(handleRef, () => ({ focus: () => taRef.current?.focus() }), []);

  // auto-grow
  useLayoutEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`;
  }, [value]);

  useEffect(() => () => recRef.current?.stop(), []);

  const canSend = value.trim().length > 0 && !generating;

  const fireEffects = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const id = ++uid.current;
    const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
    const y = e.clientY ? e.clientY - rect.top : rect.height / 2;
    setRipples((r) => [...r, { id, x, y }]);
    setTimeout(() => setRipples((r) => r.filter((v) => v.id !== id)), 700);

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const n = 14;
    const parts = Array.from({ length: n }, (_, i) => {
      const ang = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 34 + Math.random() * 34;
      return {
        dx: Math.cos(ang) * dist,
        dy: Math.sin(ang) * dist - 10,
        size: 3 + Math.random() * 4,
        hue: ["#B89BFF", "#8A5CF6", "#6B8BFF", "#ffffff"][i % 4],
        delay: Math.random() * 60,
      };
    });
    setBursts((b) => [...b, { id, parts }]);
    setTimeout(() => setBursts((b) => b.filter((v) => v.id !== id)), 900);
  };

  const submit = useCallback(() => {
    if (!canSend) return;
    const accepted = onSend(value.trim(), []);
    if (accepted === false) return;
    setValue("");
    recRef.current?.stop();
  }, [canSend, onSend, value]);

  const onActionClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (generating) return onStop();
    if (!canSend) return;
    fireEffects(e);
    submit();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab" && !value && isEmpty && !listening && fullPrompt !== PROMPT_HINTS[0]) {
      e.preventDefault();
      setValue(fullPrompt);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!canSend) return;
      const btn = document.getElementById("soul-send");
      if (btn) {
        fireEffects({ currentTarget: btn, clientX: 0, clientY: 0 } as unknown as React.MouseEvent<HTMLButtonElement>);
      }
      submit();
    }
  };

  const toggleMic = () => {
    if (!SpeechRec) return;
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = new SpeechRec();
    rec.lang = navigator.language || "en-US";
    rec.interimResults = true;
    rec.continuous = true;
    baseRef.current = value ? value.replace(/\s*$/, " ") : "";
    rec.onresult = (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      let t = "";
      for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript;
      setValue(baseRef.current + t);
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
    };
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[760px] px-3 pb-3 sm:px-4 sm:pb-5">
      <div
        className={cn(
          "glass-strong rounded-[28px] transition-[box-shadow,border-color] duration-300 ease-out",
          "shadow-[0_0_0_0_rgba(138,92,246,0),0_20px_50px_-20px_rgba(0,0,0,0.8)]",
          "focus-within:border-lilac/60 focus-within:shadow-[0_0_0_1px_rgba(184,155,255,0.35),0_0_38px_2px_rgba(138,92,246,0.4),0_20px_60px_-20px_rgba(107,139,255,0.5)]",
        )}
      >
        <div className="flex items-end gap-1.5 py-2.5 pl-5 pr-2.5">
          <textarea
            ref={taRef}
            rows={1}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={listening ? "Listening…" : isEmpty ? typingHint || "Ask anything…" : "Ask anything, I'm here to help…"}
            aria-label="Ask anything"
            className="max-h-[200px] min-h-[44px] flex-1 resize-none bg-transparent py-[10px] text-[15.5px] leading-[24px] text-white placeholder:text-white/35 focus:outline-none"
          />

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={toggleMic}
              disabled={!SpeechRec}
              aria-label={listening ? "Stop voice input" : "Start voice input"}
              aria-pressed={listening}
              title={SpeechRec ? "Voice input" : "Voice input isn't supported in this browser"}
              className={cn(
                "relative grid h-11 w-11 place-items-center rounded-full text-white/55 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-soul/20 hover:text-white disabled:opacity-30 disabled:hover:translate-y-0 disabled:hover:bg-transparent",
                listening && "bg-soul/25 text-white",
              )}
            >
              {listening && <span className="absolute inset-1 rounded-full border border-lilac/70 animate-listen" />}
              <Mic size={20} />
            </button>
          </div>

          <div className="relative shrink-0">
            <button
              id="soul-send"
              type="button"
              onClick={onActionClick}
              disabled={!generating && !canSend}
              aria-label={generating ? "Stop generating" : "Send message"}
              className={cn(
                "relative grid h-11 w-11 place-items-center overflow-hidden rounded-full text-white transition-all duration-300 ease-out",
                "bg-gradient-to-br from-soul via-[#7a72f8] to-nebula",
                "shadow-[0_0_22px_2px_rgba(138,92,246,0.55)] hover:-translate-y-0.5 hover:shadow-[0_0_34px_6px_rgba(138,92,246,0.75)] active:scale-95",
                "disabled:cursor-not-allowed disabled:from-soul/25 disabled:via-soul/20 disabled:to-nebula/25 disabled:text-white/40 disabled:shadow-none disabled:hover:translate-y-0",
              )}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={generating ? "stop" : "send"}
                  initial={{ scale: 0.4, opacity: 0, rotate: -40 }}
                  animate={{ scale: 1, opacity: 1, rotate: 0 }}
                  exit={{ scale: 0.4, opacity: 0, rotate: 40 }}
                  transition={{ type: "spring", stiffness: 500, damping: 28 }}
                  className="grid place-items-center"
                >
                  {generating ? <Square size={15} fill="currentColor" /> : <ArrowUp size={21} strokeWidth={2.4} />}
                </motion.span>
              </AnimatePresence>
              {ripples.map((r) => (
                <span
                  key={r.id}
                  className="pointer-events-none absolute rounded-full bg-white/60 animate-ripple"
                  style={{ left: r.x - 44, top: r.y - 44, width: 88, height: 88 }}
                />
              ))}
            </button>
            {/* particle burst */}
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0">
              {bursts.map((b) =>
                b.parts.map((p, i) => (
                  <span
                    key={`${b.id}-${i}`}
                    className="absolute rounded-full animate-particle"
                    style={
                      {
                        width: p.size,
                        height: p.size,
                        left: -p.size / 2,
                        top: -p.size / 2,
                        background: p.hue,
                        boxShadow: `0 0 8px ${p.hue}`,
                        animationDelay: `${p.delay}ms`,
                        "--dx": `${p.dx}px`,
                        "--dy": `${p.dy}px`,
                      } as React.CSSProperties
                    }
                  />
                )),
              )}
            </div>
          </div>
        </div>
      </div>
      <p className="mt-2 hidden text-center text-[11px] tracking-wide text-white/30 sm:block">
        <kbd className="font-sans">Enter</kbd> to send · <kbd className="font-sans">Shift + Enter</kbd> for a new line ·{" "}
        <kbd className="font-sans">/</kbd> to focus · SOUL can make mistakes
      </p>
    </div>
  );
}
