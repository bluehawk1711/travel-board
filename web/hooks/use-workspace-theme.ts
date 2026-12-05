"use client";

import { useEffect } from "react";
import { useMySettings } from "@/lib/queries";

export function useWorkspaceTheme() {
  const { data } = useMySettings();
  const mode = data?.themeMode ?? "SYSTEM";

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => root.classList.toggle("dark", mode === "DARK" || (mode === "SYSTEM" && media.matches));
    apply();
    media.addEventListener("change", apply);
    return () => {
      media.removeEventListener("change", apply);
      root.classList.remove("dark");
    };
  }, [mode]);
}
