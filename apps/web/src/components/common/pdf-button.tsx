import { FileDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../ui/button';

/** Opens the record as the shop's own printed paper, ready to save as a PDF. */
export const PdfButton = ({ to, label = 'PDF' }: { to: string; label?: string }) => (
  <Button variant="outline" size="sm" asChild>
    <Link to={to}>
      <FileDown aria-hidden="true" /> {label}
    </Link>
  </Button>
);
