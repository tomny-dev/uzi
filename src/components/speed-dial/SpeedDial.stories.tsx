import type { Meta, StoryObj } from '@storybook/react';
import { SpeedDial } from './SpeedDial';

export default {
  title: 'Actions/SpeedDial',
  component: SpeedDial,
  args: {
    label: 'Quick actions',
    closeLabel: 'Close actions',
    badgeActionId: 'saved',
    actions: [
      { id: 'help', label: 'Help', icon: '?', onSelect: () => {} },
      { id: 'saved', label: 'Saved', icon: '★', count: 2, onSelect: () => {} },
    ],
  },
} satisfies Meta<typeof SpeedDial>;

export const Default: StoryObj<typeof SpeedDial> = {};
