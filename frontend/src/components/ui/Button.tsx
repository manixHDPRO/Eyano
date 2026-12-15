
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { buttonClassName, type ButtonSize, type ButtonVariant } from "./button-styles";

export type { ButtonSize, ButtonVariant } from "./button-styles";
// Compatibilité : ces classes étaient exportées depuis ce fichier.
export { ghostLinkClassName, linkButtonClassName } from "./button-styles";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Affiche un indicateur et désactive le bouton pendant une opération. */
  loading?: boolean;
  /** Icône placée avant le libellé. */
  icon?: ReactNode;
  children: ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading = false, icon, className = "", children, type = "button", disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClassName({ variant, size, className })}
      {...props}
    >
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
});

export function Spinner({ className = "size-3.5" }: { className?: string }) {
  return (
    <span
      className={`${className} inline-block shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none`}
      aria-hidden
    />
  );
}
