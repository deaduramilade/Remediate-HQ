"use client";

import React from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";

interface AlertBannerProps {
  variant: "error" | "success";
  message: string | null | undefined;
}

export function AlertBanner({ variant, message }: AlertBannerProps) {
  if (!message) return null;
  const isError = variant === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
        isError
          ? "border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
          : "border-emerald-500/30 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200"
      }`}
    >
      {isError ? (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
      )}
      <span>{message}</span>
    </div>
  );
}
