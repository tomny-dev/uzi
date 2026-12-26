import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpeedDial } from './SpeedDial';

afterEach(cleanup);

describe('SpeedDial', () => {
  it('mirrors a count, opens labeled actions and closes after selection', () => {
    const onSelect = vi.fn();
    const action = { id: 'saved', label: 'Saved', icon: '+', count: 2, onSelect };
    const props = { label: 'Actions', closeLabel: 'Close', badgeActionId: 'saved' };
    const { rerender } = render(<SpeedDial {...props} actions={[action]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions, Saved (2)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Saved (2)' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<SpeedDial {...props} actions={[{ ...action, count: 0 }]} />);
    expect(screen.getByRole('button', { name: 'Actions' }).textContent).toBe('');
  });

  it('dismisses via Escape and the close button without invoking an action', () => {
    const onSelect = vi.fn();
    render(<SpeedDial label="Actions" closeLabel="Dismiss" actions={[{ id: 'help', label: 'Help', icon: '?', onSelect }]} />);
    const button = screen.getByRole('button', { name: 'Actions' });
    fireEvent.click(button);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });
});
