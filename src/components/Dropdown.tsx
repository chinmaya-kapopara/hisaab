'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface DropdownOption {
  value: string;
  label: string;
  hint?: string;
}

interface DropdownProps {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel: string;
  align?: 'left' | 'right';
  menuMinWidth?: number;
  className?: string;
  /** `bare` renders the trigger without its own border — for embedding inside another pill control. */
  variant?: 'default' | 'bare';
}

/**
 * Custom dropdown: opens as a menu anchored directly beneath the trigger
 * (never a native OS popup), closes on select / outside click / Escape,
 * and supports full keyboard navigation.
 */
export function Dropdown({
  value,
  options,
  onChange,
  placeholder = 'Select…',
  ariaLabel,
  align = 'left',
  menuMinWidth,
  className = '',
  variant = 'default',
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Keyboard support while open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlighted((h) => Math.min(h + 1, options.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlighted((h) => Math.max(h - 1, 0));
      } else if (e.key === 'Enter' && highlighted >= 0) {
        e.preventDefault();
        onChange(options[highlighted].value);
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, highlighted, options, onChange]);

  const openMenu = () => {
    setHighlighted(options.findIndex((o) => o.value === value));
    setOpen(true);
  };

  return (
    <div ref={rootRef} className={`dropdown-root relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openMenu())}
        className={`dropdown-trigger ${variant === 'bare' ? 'dropdown-trigger--bare' : ''} ${open ? 'is-open' : ''}`}
      >
        <span className={`dropdown-trigger-label ${selected ? '' : 'is-placeholder'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown className={`dropdown-chevron ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="listbox"
          className={`dropdown-menu ${align === 'right' ? 'dropdown-menu-right' : ''}`}
          style={menuMinWidth ? { minWidth: menuMinWidth } : undefined}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`dropdown-item ${isSelected ? 'is-selected' : ''} ${idx === highlighted ? 'is-highlighted' : ''}`}
                onMouseEnter={() => setHighlighted(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span className="dropdown-item-label">
                  {opt.label}
                  {opt.hint && <span className="dropdown-item-hint">{opt.hint}</span>}
                </span>
                {isSelected && <Check className="dropdown-item-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
