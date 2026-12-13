import React, { useEffect, useState } from 'react';
import { parseSanitizedNumber, sanitizeNumericString } from '../lib/numericInputUtils';

interface Props {
  value: number;
  onChange: (nextValue: number) => void;
  min?: number;
  max?: number;
  allowDecimal?: boolean;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

/**
 * Tablet- & Android-friendly numeric input that prevents leading-zero bugs (e.g. "0499")
 * and strips odd/invalid characters cleanly while keeping the numeric keypad active.
 */
export const NumericInput: React.FC<Props> = ({
  value,
  onChange,
  min = 0,
  max,
  allowDecimal = false,
  placeholder,
  className = '',
  disabled = false,
  ariaLabel
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(String(value));

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const clean = sanitizeNumericString(e.target.value, allowDecimal);
    setDraft(clean);
    if (clean === '' || clean === '0.') {
      onChange(min);
      return;
    }
    const parsed = Number(clean);
    if (!Number.isNaN(parsed)) {
      const clamped = typeof max === 'number' ? Math.min(max, parsed) : parsed;
      onChange(clamped);
    }
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    if (value === 0) {
      setDraft('');
    } else {
      e.target.select();
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const finalNum = parseSanitizedNumber(draft, min, max);
    onChange(finalNum);
    setDraft(String(finalNum));
  };

  return (
    <input
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      value={draft}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={ariaLabel}
      className={className}
    />
  );
};
