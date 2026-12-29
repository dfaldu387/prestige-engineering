import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { FieldGrid, type FieldDef } from '../components/common/record-dialog';

vi.mock('../hooks/use-auth', () => ({ useAuth: () => ({ can: () => true }) }));

function Form({ field, value }: { field: Partial<FieldDef>; value: string }) {
  const form = useForm({ defaultValues: { x: value } });
  return <FieldGrid form={form as never} fields={[{ name: 'x', label: 'Choice', type: 'select', ...field }]} />;
}
const shown = () => {
  const select = screen.getByLabelText<HTMLSelectElement>('Choice');
  return [select.value, select.selectedOptions[0]?.textContent];
};
const AB = [
  { value: 'a', label: 'First' },
  { value: 'b', label: 'Second' },
];

it('says that a master is still empty and links to it', () => {
  render(<Form value="" field={{ placeholder: 'Select part', master: 'parts', options: [] }} />);
  expect(shown()).toEqual(['', 'No parts added yet']);
  expect(screen.getByRole('link', { name: /Part master/ })).toHaveAttribute('href', '/masters/parts');
});

it('asks to select once the master has records', () => {
  render(<Form value="" field={{ placeholder: 'Select part', master: 'parts', options: AB }} />);
  expect(shown()).toEqual(['', 'Select part']);
  expect(screen.queryByRole('link')).toBeNull();
});

it('never shows a choice that is not the stored one', () => {
  const { unmount } = render(<Form value="" field={{ options: AB }} />);
  expect(shown()).toEqual(['', 'Select']);
  unmount();
  render(<Form value="old" field={{ options: AB }} />);
  expect(shown()).toEqual(['old', 'old']);
});
