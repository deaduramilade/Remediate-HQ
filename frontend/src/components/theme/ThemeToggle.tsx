"use client";

import React from "react";
import ThemeSwitch from "@/components/library/ThemeSwitch";
import { useTheme } from "@/components/theme/ThemeProvider";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  return (
    <ThemeSwitch theme={theme} onThemeChange={setTheme} defaultEffect="rain" />
  );
}

