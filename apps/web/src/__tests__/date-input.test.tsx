import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm } from 'react-hook-form';
import { Dialog, DialogContent } from '../components/ui/dialog';
import { Input } from '../components/ui/input';

function Field({
  start = '2026-12-26',
  ...props
}: {
  start?: string;
  max?: string;
  required?: boolean;
  type?: string;
}) {
  const [value, setValue] = useState(start);
  return <Input type="date" aria-label="Date" {...props} value={value} onChange={(e) => setValue(e.target.value)} />;
}
const open = () => userEvent.click(screen.getByRole('button', { name: 'Open calendar' }));

it('picks a day in another month and closes', async () => {
  render(<Field />);
  await open();
  expect(screen.getByRole('button', { name: '26 December 2026' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
  await userEvent.click(screen.getByRole('button', { name: '30 November 2026' }));
  expect(screen.getByLabelText('Date')).toHaveValue('2026-11-30');
  expect(screen.queryByText('Today')).toBeNull();
});

it('does not go past the last allowed day, by mouse or keyboard', async () => {
  render(<Field max="2026-12-26" required />);
  await open();
  expect(screen.getByRole('button', { name: '27 December 2026' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  await userEvent.keyboard('{ArrowRight}{ArrowUp}{ArrowLeft}{Enter}');
  expect(screen.getByLabelText('Date')).toHaveValue('2026-12-18');
});

it('chooses month and year, and keeps the time of a date with time', async () => {
  render(<Field type="datetime-local" start="2026-12-31T14:30" />);
  await open();
  await userEvent.click(screen.getByRole('button', { name: 'December 2026' }));
  await userEvent.click(screen.getByRole('button', { name: 'Next year' }));
  await userEvent.click(screen.getByRole('button', { name: 'Feb' }));
  await userEvent.click(screen.getByRole('button', { name: '28 February 2027' }));
  expect(screen.getByLabelText('Date')).toHaveValue('2027-02-28T14:30');
});

it('works in a form inside a dialog, where Escape closes only the calendar', async () => {
  const onOpenChange = vi.fn();
  const save = vi.fn();
  function Form() {
    const form = useForm({ defaultValues: { day: '2026-12-26' } });
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <form onSubmit={form.handleSubmit((v) => save(v))}>
            <Input type="date" {...form.register('day')} />
            <button>Save</button>
          </form>
        </DialogContent>
      </Dialog>
    );
  }
  render(<Form />);
  await open();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByText('Today')).toBeNull();
  expect(onOpenChange).not.toHaveBeenCalled();
  await open();
  await userEvent.click(screen.getByRole('button', { name: '1 December 2026' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(save).toHaveBeenCalledWith({ day: '2026-12-01' });
});

it('picks a whole month where the field holds a month', async () => {
  render(<Field type="month" start="2026-12" required />);
  await open();
  expect(screen.getByRole('button', { name: 'Dec' })).toHaveFocus();
  await userEvent.click(screen.getByRole('button', { name: 'Previous year' }));
  await userEvent.click(screen.getByRole('button', { name: 'Mar' }));
  expect(screen.getByLabelText('Date')).toHaveValue('2025-03');
});
