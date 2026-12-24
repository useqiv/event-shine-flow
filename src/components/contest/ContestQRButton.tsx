import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ContestQRPanel } from '@/components/contest/ContestQRPanel';
import { getContestQrUrl } from '@/lib/urlHelpers';

interface ContestQRButtonProps {
  contestId: string;
  contestTitle: string;
  customSlug?: string | null;
  variant?: 'thumbnail' | 'button';
}

export const ContestQRButton: React.FC<ContestQRButtonProps> = ({
  contestId,
  contestTitle,
  customSlug,
  variant = 'button',
}) => {
  const [open, setOpen] = useState(false);
  const contestUrl = getContestQrUrl(contestId);

  return (
    <>
      {variant === 'thumbnail' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex-shrink-0 p-1.5 bg-white rounded-lg border border-border shadow-sm active:scale-95 transition-transform"
          aria-label="Show contest QR code"
        >
          <QRCodeSVG value={contestUrl} size={40} level="L" />
        </button>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          <QrCode className="h-4 w-4 sm:mr-2" />
          <span className="hidden sm:inline">QR Code</span>
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-primary" />
              Contest QR Code
            </DialogTitle>
            <DialogDescription>
              This QR code belongs only to <span className="font-medium">{contestTitle}</span>. Scan it to open this contest page.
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
    </>
  );
};
