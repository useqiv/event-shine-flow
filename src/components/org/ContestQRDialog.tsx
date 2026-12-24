import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { ContestQRPanel } from '@/components/contest/ContestQRPanel';

interface ContestQRDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contestId: string;
  contestTitle: string;
  customSlug?: string | null;
}

export const ContestQRDialog: React.FC<ContestQRDialogProps> = ({
  open,
  onOpenChange,
  contestId,
  contestTitle,
  customSlug,
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>QR Code for {contestTitle}</DialogTitle>
          <DialogDescription>
            This QR code belongs only to {contestTitle}. Scan it to open this contest page.
          </DialogDescription>
        </DialogHeader>

        <div className="py-2">
          <ContestQRPanel
            contestId={contestId}
            contestTitle={contestTitle}
            customSlug={customSlug}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};
