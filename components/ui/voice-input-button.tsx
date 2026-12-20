"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { toastError } from "@/lib/toast";
import { cn } from "@/lib/utils";

type SpeechRecognitionAlternativeLike = {
  transcript: string;
};

type SpeechRecognitionResultLike = {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
};

type SpeechRecognitionErrorEventLike = {
  error?: string;
};

type SpeechRecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

type VoiceInputButtonProps = {
  onTranscript: (text: string) => void;
  className?: string;
  compact?: boolean;
  disabled?: boolean;
};

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function VoiceInputButton({
  onTranscript,
  className,
  compact = false,
  disabled = false,
}: VoiceInputButtonProps) {
  const [supported, setSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  useEffect(() => {
    setSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors on unmount.
      }
    };
  }, []);

  if (!supported) {
    return null;
  }

  const toggleListening = () => {
    if (disabled) return;

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors.
      }
      setIsListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    try {
      const recognition = new Ctor();
      recognition.lang = "cs-CZ";
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => setIsListening(true);
      recognition.onend = () => setIsListening(false);
      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === "not-allowed") {
          toastError("Přístup k mikrofonu byl zamítnut. Povolte mikrofon v prohlížeči.");
        } else if (event.error && event.error !== "no-speech" && event.error !== "aborted") {
          toastError("Hlasový přepis se nezdařil. Zkuste to znovu.");
        }
      };
      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const item = event.results[i];
          if (item?.isFinal && item[0]?.transcript) {
            parts.push(item[0].transcript.trim());
          }
        }
        const spoken = parts.join(" ").trim();
        if (spoken) {
          onTranscriptRef.current(spoken);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      toastError("Hlasové diktování nelze spustit.");
    }
  };

  return (
    <button
      type="button"
      onClick={toggleListening}
      disabled={disabled}
      title={isListening ? "Zastavit diktování" : "Nadiktovat hlasem (čeština)"}
      aria-label={isListening ? "Zastavit diktování" : "Nadiktovat hlasem"}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-50",
        compact ? "h-9 px-2.5" : "h-8 px-2.5",
        isListening
          ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
          : "border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-700",
        className
      )}
    >
      {isListening ? (
        <>
          <MicOff className="h-3.5 w-3.5 animate-pulse" />
          {!compact ? <span>Naslouchám...</span> : null}
        </>
      ) : (
        <>
          <Mic className="h-3.5 w-3.5" />
          {!compact ? <span>Diktovat</span> : null}
        </>
      )}
    </button>
  );
}
