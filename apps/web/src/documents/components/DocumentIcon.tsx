import type { DocumentType } from '@lomi/contracts/document-type';
import {
  ChartNoAxesColumnIncreasing,
  ReceiptText,
  ScrollText,
  type LucideIcon,
} from 'lucide-react';

export const documentTypeIcons = {
  invoice: ReceiptText,
  lease: ScrollText,
  market_report: ChartNoAxesColumnIncreasing,
} satisfies Record<DocumentType, LucideIcon>;

export function DocumentIcon({ type }: { type: DocumentType }) {
  const Icon = documentTypeIcons[type];
  return (
    <span aria-hidden="true" className={'document-icon ' + type}>
      <Icon size={23} strokeWidth={1.6} />
    </span>
  );
}
