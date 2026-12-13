import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

type Variant = 'primary' | 'outline' | 'danger';
type Size = 'md' | 'lg' | 'sm';

const BASE = 'inline-flex items-center justify-center gap-2 rounded-lg border font-semibold transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 disabled:pointer-events-none';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-mineral-blue text-on-mineral-blue border-mineral-blue hover:bg-on-primary-container hover:border-on-primary-container',
  outline: 'bg-white text-ink border-rule-gray hover:bg-surface-container-low hover:border-outline-variant',
  danger: 'bg-secondary text-on-secondary border-secondary hover:bg-on-secondary-container hover:border-on-secondary-container',
};
const SIZE: Record<Size, string> = {
  lg: 'px-5 py-3 font-body text-body-md',
  md: 'px-4 py-2.5 font-body text-body-sm',
  sm: 'px-3 py-2 font-body text-body-sm',
};
export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', extra = '') =>
  `${BASE} ${VARIANT[variant]} ${SIZE[size]} ${extra}`.trim();

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: Size; children: ReactNode }
export function Button({ variant, size, className = '', type = 'button', ...rest }: Props) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}

export function ButtonLink({ variant, size, className = '', ...rest }: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />;
}
