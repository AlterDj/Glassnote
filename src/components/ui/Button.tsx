import type { ButtonHTMLAttributes } from 'react';

/** Filled (the main action), soft (the others), or a round icon. */
export type ButtonVariant = 'solid' | 'soft' | 'icon';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

/**
 * A button in one of the app's three looks: `solid-button`, `soft-button` or
 * `icon-button`. Extra classes add a place-specific size or spacing.
 */
export function Button({ variant = 'soft', className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={[`${variant}-button`, className].filter(Boolean).join(' ')} {...rest} />;
}
