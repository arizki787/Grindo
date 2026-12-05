import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SettingsForm from '@/app/ui/Settings';

describe('SettingsForm', () => {
  it('renders initial focus and break durations', () => {
    render(<SettingsForm focusTime={25} breakTime={5} onSave={vi.fn()} />);

    expect(screen.getByText('25m')).toBeInTheDocument();
    expect(screen.getByText('5m')).toBeInTheDocument();
  });

  it('calls onSave with updated durations and shows confirmation message', () => {
    const onSave = vi.fn();

    render(<SettingsForm focusTime={25} breakTime={5} onSave={onSave} />);

    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(2);

    fireEvent.change(sliders[0], { target: { value: '45' } });
    fireEvent.change(sliders[1], { target: { value: '10' } });

    expect(screen.getByText('45m')).toBeInTheDocument();
    expect(screen.getByText('10m')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /save settings/i }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(45, 10);
    expect(screen.getByText('Settings saved successfully!')).toBeInTheDocument();
  });
});
