import { Printer } from 'lucide-react';
import { Button } from '../ui/button';

/** Prints the record on the page; menus and buttons are left out by the print styles. */
export const PrintButton = () => (
  <Button variant="outline" size="sm" onClick={() => window.print()}>
    <Printer aria-hidden="true" /> Print
  </Button>
);
