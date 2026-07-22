/**
 * Character-creator preview rotation behavior: stable eight-direction turn
 * order (N → NE → E → SE → S → SW → W → NW), a matching direction label, and
 * a facing that survives appearance changes. Canvas painting itself is
 * covered by character-pose.test.ts; jsdom has no 2D context, and the
 * component guards on that, so these tests focus on the control logic.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultAppearance } from '@pokentara/account-core';
import { CharacterPreview } from '../../components/account/CharacterPreview';

/** Full forward cycle starting after the initial south facing. */
const FORWARD_FROM_SOUTH = ['sw', 'w', 'nw', 'n', 'ne', 'e', 'se', 's'] as const;
const REVERSE_FROM_SOUTH = ['se', 'e', 'ne', 'n', 'nw', 'w', 'sw', 's'] as const;

beforeEach(() => {
  // jsdom returns null from getContext anyway; make it explicit and silent.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function facing(): string | null {
  return screen.getByTestId('character-preview').getAttribute('data-facing');
}

describe('CharacterPreview rotation', () => {
  it('starts facing south', () => {
    render(<CharacterPreview appearance={defaultAppearance} />);
    expect(facing()).toBe('s');
  });

  it('the forward control rotates through all eight directions in the stable order', () => {
    render(<CharacterPreview appearance={defaultAppearance} />);
    const forward = screen.getByRole('button', { name: 'Turn character right' });
    for (const expected of FORWARD_FROM_SOUTH) {
      fireEvent.click(forward);
      expect(facing()).toBe(expected);
      expect(screen.getByText(`facing ${expected.toUpperCase()}`)).toBeTruthy();
    }
  });

  it('the reverse control uses the opposite order', () => {
    render(<CharacterPreview appearance={defaultAppearance} />);
    const reverse = screen.getByRole('button', { name: 'Turn character left' });
    for (const expected of REVERSE_FROM_SOUTH) {
      fireEvent.click(reverse);
      expect(facing()).toBe(expected);
    }
  });

  it('preserves the selected direction when the appearance changes', () => {
    const { rerender } = render(<CharacterPreview appearance={defaultAppearance} />);
    const forward = screen.getByRole('button', { name: 'Turn character right' });
    fireEvent.click(forward);
    fireEvent.click(forward); // s → sw → w
    expect(facing()).toBe('w');
    rerender(
      <CharacterPreview appearance={{ ...defaultAppearance, outfitPalette: 'outfit-rust' }} />,
    );
    expect(facing()).toBe('w');
    rerender(<CharacterPreview appearance={{ ...defaultAppearance, bodyVariant: 'sturdy' }} />);
    expect(facing()).toBe('w');
  });
});
