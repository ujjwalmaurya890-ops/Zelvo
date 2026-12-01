"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { UI_DICTIONARY, type Dictionary } from "@/lib/i18n/jaipur-locales";
import type { LocaleCode } from "@/types/nearly";

interface LocaleContextValue {
  locale: LocaleCode;
  setLocale: (locale: LocaleCode) => void;
  t: Dictionary;
}

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<LocaleCode>("en");

  useEffect(() => {
    const saved = window.localStorage.getItem("zelvo_locale");
    if (saved === "en" || saved === "hi" || saved === "hinglish") {
      setLocaleState(saved);
    }
  }, []);

  const setLocale = (next: LocaleCode) => {
    setLocaleState(next);
    window.localStorage.setItem("zelvo_locale", next);
  };

  return (
    <LocaleContext.Provider
      value={{
        locale,
        setLocale,
        t: UI_DICTIONARY[locale],
      }}
    >
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used within LocaleProvider");
  return ctx;
}
