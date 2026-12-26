import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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

  it('hides on downward scroll and returns on reversal, at the end or after idle', () => {
    vi.useFakeTimers();
    try {
      const target = document.createElement('div');
      Object.defineProperties(target, { scrollHeight: { value: 800 }, clientHeight: { value: 400 } });
      render(<SpeedDial label="Actions" closeLabel="Close" scrollTarget={{ current: target }}
        actions={[{ id: 'help', label: 'Help', icon: '?', onSelect: vi.fn() }]} />);
      const trigger = screen.getByRole('button', { name: 'Actions' });
      const scroll = (scrollTop: number) => fireEvent.scroll(target, { target: { scrollTop } });
      scroll(100);
      expect(trigger.dataset.hidden).toBe('true');
      scroll(80);
      expect(trigger.dataset.hidden).toBeUndefined();
      scroll(400);
      expect(trigger.dataset.hidden).toBeUndefined();
      scroll(200);
      scroll(220);
      expect(trigger.dataset.hidden).toBe('true');
      act(() => { vi.advanceTimersByTime(1000); });
      expect(trigger.dataset.hidden).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
