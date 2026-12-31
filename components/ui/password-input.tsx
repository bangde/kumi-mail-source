"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Eye, EyeOff } from "@/components/icons";
import { IconButton } from "@/components/ui/icon-button";
import { Input, type InputProps } from "@/components/ui/input";
import { cn } from "@/lib/cn";

/**
 * Kumi Mail: a password field with an eye to see what is typed. It keeps that
 * to itself, unless `shown` and `onShownChange` open several fields together.
 * No ligatures: Inter draws the x in "7x6" as a multiplication sign.
 */
export function PasswordInput({ shown, onShownChange, className, ...input }: Omit<InputProps, "type"> & {
  shown?: boolean;
  onShownChange?: (shown: boolean) => void;
}) {
  const t = useTranslations("login");
  const [own, setOwn] = useState(false);
  const open = shown ?? own;
  return (
    <div className="relative">
      <Input autoCapitalize="none" spellCheck={false} {...input} type={open ? "text" : "password"} className={cn(className, "pe-10 [font-variant-ligatures:no-contextual]")} />
      <IconButton
        label={open ? t("hide_password") : t("show_password")}
        aria-pressed={open}
        onClick={() => { setOwn(!open); onShownChange?.(!open); }}
        className="absolute end-1 top-1/2 -translate-y-1/2 text-muted-foreground"
      >
        {open ? <EyeOff /> : <Eye />}
      </IconButton>
    </div>
  );
}
