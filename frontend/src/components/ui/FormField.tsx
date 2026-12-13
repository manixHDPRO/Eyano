import type { ReactNode } from "react";
import {
  compactInputClassName,
  compactTextareaClassName,
  errorTextClassName,
  hintClassName,
  inputClassName,
  labelClassName,
  textareaClassName,
} from "./form-styles";

type FormFieldProps = {
  label: string;
  htmlFor?: string;
  hint?: string;
  /** Message d'erreur : remplace l'aide et s'affiche en rouge. */
  error?: string | null;
  /** Ajoute une mention « facultatif » au libellé. */
  optional?: boolean;
  className?: string;
  children?: ReactNode;
};

export function FormField({ label, htmlFor, hint, error, optional = false, className, children }: FormFieldProps) {
  return (
    <label className={`block ${className ?? ""}`} htmlFor={htmlFor}>
      <span className={labelClassName}>
        {label}
        {optional ? <span className="ml-1 font-normal text-fg-muted">(facultatif)</span> : null}
      </span>
      {children}
      {error ? (
        <p className={errorTextClassName} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className={hintClassName}>{hint}</p>
      ) : null}
    </label>
  );
}

type FormSectionProps = {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /**
   * `stacked` (défaut) : titre au-dessus des champs.
   * `aside` : titre et explication à gauche, champs à droite (fiches longues, écran large).
   */
  layout?: "stacked" | "aside";
};

export function FormSection({ title, description, children, layout = "stacked" }: FormSectionProps) {
  if (layout === "aside") {
    return (
      <section className="grid rounded-panel border border-line bg-surface lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <div className="border-b border-line p-5 lg:border-r lg:border-b-0">
          <h2 className="text-base font-semibold text-fg-strong">{title}</h2>
          {description ? <div className="mt-1.5 text-sm leading-relaxed text-fg-muted">{description}</div> : null}
        </div>
        <div className="min-w-0 p-5">{children}</div>
      </section>
    );
  }

  return (
    <section className="rounded-panel border border-line bg-surface p-5">
      <h2 className="text-base font-semibold text-fg-strong">{title}</h2>
      {description ? <div className="mt-1 text-sm text-fg-muted">{description}</div> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export { compactInputClassName, compactTextareaClassName, inputClassName, textareaClassName };
