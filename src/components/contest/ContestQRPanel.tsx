import React, { useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/ui/button';
import { Copy, Download, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { getContestQrUrl } from '@/lib/urlHelpers';

interface ContestQRPanelProps {
  contestId: string;
  contestTitle: string;
  customSlug?: string | null;
  size?: number;
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const ContestQRPanel: React.FC<ContestQRPanelProps> = ({
  contestId,
  contestTitle,
  customSlug,
  size = 200,
}) => {
  const qrRef = useRef<HTMLDivElement>(null);
  // Bind the QR to this contest ID so every contest has its own scannable code.
  const contestUrl = getContestQrUrl(contestId);
  const fileSlug = (customSlug || contestTitle || contestId)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const getSvgMarkup = () => {
    const svg = qrRef.current?.querySelector('svg');
    if (!svg) return null;
    return new XMLSerializer().serializeToString(svg);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(contestUrl);
      toast.success('Contest link copied to clipboard!');
    } catch {
      toast.error('Unable to copy the contest link');
    }
  };

  const handleDownload = () => {
    const svgData = getSvgMarkup();
    if (!svgData) return;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const objectUrl = URL.createObjectURL(svgBlob);

    img.onload = () => {
      canvas.width = 500;
      canvas.height = 620;

      if (ctx) {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 70, 40, 360, 360);

        ctx.fillStyle = 'black';
        ctx.font = 'bold 24px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(contestTitle, canvas.width / 2, 450, 440);

        ctx.font = '16px sans-serif';
        ctx.fillStyle = '#666';
        ctx.fillText('Scan to open this contest', canvas.width / 2, 482);

        ctx.font = '13px sans-serif';
        ctx.fillText(contestUrl.replace(/^https?:\/\//, ''), canvas.width / 2, 512, 440);
      }

      const link = document.createElement('a');
      link.download = `qr-contest-${fileSlug || contestId}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();

      URL.revokeObjectURL(objectUrl);
      toast.success('Contest QR code downloaded!');
    };

    img.src = objectUrl;
  };

  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.error('Please allow popups to print');
      return;
    }

    const svgData = getSvgMarkup();
    if (!svgData) return;

    const safeTitle = escapeHtml(contestTitle);
    const safeUrl = escapeHtml(contestUrl);

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${safeTitle} QR Code</title>
          <style>
            body {
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              min-height: 100vh;
              margin: 0;
              font-family: system-ui, sans-serif;
            }
            .container {
              text-align: center;
              padding: 40px;
              border: 2px dashed #ccc;
              border-radius: 16px;
            }
            h1 {
              margin: 20px 0 8px;
              font-size: 24px;
            }
            p {
              margin: 0;
              color: #666;
            }
            .qr {
              margin: 0 auto;
            }
            .url {
              font-size: 12px;
              margin-top: 16px;
              word-break: break-all;
              max-width: 320px;
            }
            @media print {
              .container {
                border: none;
              }
            }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="qr">${svgData}</div>
            <h1>${safeTitle}</h1>
            <p>Scan to open this contest</p>
            <p class="url">${safeUrl}</p>
          </div>
          <script>
            window.onload = () => {
              window.print();
              window.close();
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div ref={qrRef} className="bg-white p-4 rounded-lg border border-border">
        <QRCodeSVG
          value={contestUrl}
          size={size}
          level="H"
          includeMargin
        />
      </div>

      <p className="text-sm text-muted-foreground text-center break-all px-2">
        {contestUrl}
      </p>

      <div className="flex flex-wrap gap-2 w-full">
        <Button onClick={handleDownload} className="flex-1 min-w-[120px]">
          <Download className="mr-2 h-4 w-4" />
          Download
        </Button>
        <Button onClick={handlePrint} variant="outline" className="flex-1 min-w-[120px]">
          <Printer className="mr-2 h-4 w-4" />
          Print
        </Button>
        <Button onClick={handleCopyLink} variant="outline" className="flex-1 min-w-[120px]">
          <Copy className="mr-2 h-4 w-4" />
          Copy Link
        </Button>
      </div>
    </div>
  );
};
