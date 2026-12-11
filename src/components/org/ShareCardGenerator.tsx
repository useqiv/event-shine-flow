import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Download, Share2, Loader2, Link2, RectangleVertical, RectangleHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { getContestantUrlById } from '@/lib/urlHelpers';

interface ShareCardGeneratorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contestant: {
    id: string;
    name: string;
    photo_url: string | null;
    vote_count: number;
  };
  contest: {
    id: string;
    title: string;
    brand_primary_color?: string;
    brand_logo_url?: string;
    custom_slug?: string | null;
  };
}

type CardFormat = 'portrait' | 'landscape';

const FORMATS: Record<CardFormat, { width: number; height: number; label: string; hint: string }> = {
  // 4:5 – best for Instagram, WhatsApp status, Facebook and mobile feeds
  portrait: { width: 1080, height: 1350, label: 'Portrait', hint: 'Instagram, WhatsApp, Facebook' },
  // 1.91:1 – best for link previews, X/Twitter and LinkedIn
  landscape: { width: 1200, height: 630, label: 'Landscape', hint: 'X, LinkedIn, link previews' },
};

const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export const ShareCardGenerator: React.FC<ShareCardGeneratorProps> = ({
  open,
  onOpenChange,
  contestant,
  contest,
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [format, setFormat] = useState<CardFormat>('portrait');
  const requestId = useRef(0);

  const primaryColor = normalizeHex(contest.brand_primary_color || '#7c3aed');
  const votingUrl = getContestantUrlById(contest.id, contestant.id, contest.custom_slug);
  const displayUrl = votingUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

  const generateCard = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setIsGenerating(true);
    setPreviewUrl(null);

    const cleanups: Array<() => void> = [];

    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        toast.error('Unable to generate card (canvas unavailable). Please try again.');
        return;
      }

      const { width, height } = FORMATS[format];
      canvas.width = width;
      canvas.height = height;

      // Make sure web fonts are ready so the card matches the app typography
      try {
        await document.fonts?.ready;
      } catch {
        // ignore
      }

      // Load images (best effort – the card still renders without them)
      let photo: HTMLImageElement | null = null;
      let logo: HTMLImageElement | null = null;

      if (contestant.photo_url) {
        try {
          const r = await loadImageViaFetch(contestant.photo_url);
          photo = r.img;
          cleanups.push(r.cleanup);
        } catch (e) {
          console.error('Failed to load contestant photo:', e);
        }
      }
      if (contest.brand_logo_url) {
        try {
          const r = await loadImageViaFetch(contest.brand_logo_url);
          logo = r.img;
          cleanups.push(r.cleanup);
        } catch (e) {
          console.error('Failed to load brand logo:', e);
        }
      }

      // A newer request replaced this one while images were loading
      if (currentRequest !== requestId.current) return;

      const data: CardData = {
        name: contestant.name,
        contestTitle: contest.title,
        votes: Number(contestant.vote_count ?? 0),
        url: displayUrl,
        primary: primaryColor,
        photo,
        logo,
      };

      if (format === 'portrait') {
        drawPortrait(ctx, width, height, data);
      } else {
        drawLandscape(ctx, width, height, data);
      }

      try {
        const dataUrl = canvas.toDataURL('image/png');
        if (currentRequest === requestId.current) setPreviewUrl(dataUrl);
      } catch (e) {
        console.error('Failed to export canvas:', e);
        toast.error('Could not export this card (image permissions). Try removing external images/logos.');
      }
    } catch (e) {
      console.error('Failed to generate share card:', e);
      toast.error('Failed to generate share card. Please try again.');
    } finally {
      cleanups.forEach((fn) => {
        try {
          fn();
        } catch {
          // ignore
        }
      });
      if (currentRequest === requestId.current) setIsGenerating(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format, contestant.id, contestant.name, contestant.photo_url, contestant.vote_count, contest.id, contest.title, contest.brand_logo_url, primaryColor, displayUrl]);

  useEffect(() => {
    if (open) {
      generateCard();
    }
    return () => {
      // Invalidate in-flight requests when closing/changing
      requestId.current++;
    };
  }, [open, generateCard]);

  const fileName = `vote-${contestant.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'contestant'}-${format}.png`;

  const handleDownload = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.download = fileName;
    link.href = previewUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Share card downloaded!');
  };

  const handleShare = async () => {
    if (!previewUrl) return;

    try {
      const blob = await (await fetch(previewUrl)).blob();
      const file = new File([blob], fileName, { type: 'image/png' });
      const payload: ShareData = {
        title: `Vote for ${contestant.name}`,
        text: `Support ${contestant.name} in ${contest.title}! Vote here: ${votingUrl}`,
        files: [file],
      };

      if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
        await navigator.share(payload);
      } else {
        handleDownload();
      }
    } catch (error) {
      // User dismissed the native share sheet – nothing to do
      if ((error as Error)?.name === 'AbortError') return;
      console.error('Share failed:', error);
      handleDownload();
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(votingUrl);
      toast.success('Voting link copied!');
    } catch {
      toast.error('Could not copy the link');
    }
  };

  const ratio = FORMATS[format].width / FORMATS[format].height;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader className="pr-6 text-left">
          <DialogTitle className="truncate">Share card for {contestant.name}</DialogTitle>
          <DialogDescription>
            Download or share this card on social media to promote voting
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Format switch */}
          <div
            role="radiogroup"
            aria-label="Card format"
            className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
          >
            {(Object.keys(FORMATS) as CardFormat[]).map((key) => {
              const active = key === format;
              const Icon = key === 'portrait' ? RectangleVertical : RectangleHorizontal;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setFormat(key)}
                  className={`flex min-h-[48px] flex-col items-center justify-center rounded-lg px-2 py-1.5 text-sm font-medium transition-all ${
                    active
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Icon className="h-4 w-4" />
                    {FORMATS[key].label}
                  </span>
                  <span className="hidden text-[11px] font-normal opacity-70 sm:block">
                    {FORMATS[key].hint}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Preview */}
          <div className="rounded-2xl bg-muted/60 p-3 sm:p-4">
            <div
              className="relative mx-auto overflow-hidden rounded-xl bg-muted shadow-lg ring-1 ring-black/5"
              style={{
                aspectRatio: `${ratio}`,
                width: `min(100%, calc(52dvh * ${ratio}))`,
              }}
            >
              {isGenerating ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  <span className="text-xs">Designing your card…</span>
                </div>
              ) : previewUrl ? (
                <img
                  src={previewUrl}
                  alt={`Share card preview for ${contestant.name}`}
                  className="h-full w-full object-contain"
                  draggable={false}
                />
              ) : null}
            </div>
          </div>

          {/* Actions – thumb-friendly, stacked on small screens */}
          <div className="grid grid-cols-2 gap-2">
            <Button
              onClick={handleShare}
              disabled={!previewUrl}
              size="lg"
              className="col-span-2 h-12 text-base"
            >
              <Share2 className="mr-2 h-5 w-5" />
              Share
            </Button>
            <Button onClick={handleDownload} disabled={!previewUrl} variant="outline" className="h-11">
              <Download className="mr-2 h-4 w-4" />
              Download
            </Button>
            <Button onClick={handleCopyLink} variant="outline" className="h-11">
              <Link2 className="mr-2 h-4 w-4" />
              Copy link
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

/* -------------------------------------------------------------------------- */
/*                                  Rendering                                 */
/* -------------------------------------------------------------------------- */

interface CardData {
  name: string;
  contestTitle: string;
  votes: number;
  url: string;
  primary: string;
  photo: HTMLImageElement | null;
  logo: HTMLImageElement | null;
}

function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, primary: string) {
  // Deep, rich gradient based on the brand colour
  const lum = luminance(primary);
  const deep = shade(primary, lum > 0.55 ? -0.55 : -0.45);
  const mid = lum > 0.55 ? shade(primary, -0.25) : primary;

  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, mid);
  g.addColorStop(1, deep);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Soft light glows
  const glow1 = ctx.createRadialGradient(w * 0.85, h * 0.05, 0, w * 0.85, h * 0.05, w * 0.7);
  glow1.addColorStop(0, 'rgba(255,255,255,0.28)');
  glow1.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, w, h);

  const glow2 = ctx.createRadialGradient(w * 0.1, h * 0.95, 0, w * 0.1, h * 0.95, w * 0.6);
  glow2.addColorStop(0, 'rgba(0,0,0,0.35)');
  glow2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, w, h);

  // Subtle dot grid texture
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  const step = Math.round(Math.min(w, h) / 30);
  for (let x = step; x < w; x += step) {
    for (let y = step; y < h; y += step) {
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawAvatar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  data: CardData
) {
  // Concentric halo rings
  [1.32, 1.18].forEach((scale, i) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,255,255,${i === 0 ? 0.12 : 0.22})`;
    ctx.lineWidth = i === 0 ? 2 : 3;
    ctx.stroke();
  });

  // Drop shadow + white ring
  const ring = Math.max(8, r * 0.04);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = r * 0.18;
  ctx.shadowOffsetY = r * 0.06;
  ctx.beginPath();
  ctx.arc(cx, cy, r + ring, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  // Photo (cover-cropped, never stretched)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (data.photo) {
    drawCover(ctx, data.photo, cx - r, cy - r, r * 2, r * 2);
  } else {
    const fg = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    fg.addColorStop(0, shade(data.primary, 0.25));
    fg.addColorStop(1, shade(data.primary, -0.3));
    ctx.fillStyle = fg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = `800 ${r * 0.85}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials(data.name), cx, cy + r * 0.04);
  }
  ctx.restore();
}

function drawLogoChip(
  ctx: CanvasRenderingContext2D,
  logo: HTMLImageElement,
  anchorX: number,
  y: number,
  height: number,
  align: 'center' | 'right' | 'left',
  maxLogoWidth: number
) {
  const pad = height * 0.2;
  const innerH = height - pad * 2;
  let logoW = (logo.width / logo.height) * innerH;
  let logoH = innerH;
  if (logoW > maxLogoWidth) {
    logoW = maxLogoWidth;
    logoH = (logo.height / logo.width) * logoW;
  }
  const chipW = logoW + pad * 2;
  const x = align === 'center' ? anchorX - chipW / 2 : align === 'right' ? anchorX - chipW : anchorX;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, x, y, chipW, height, height / 2);
  ctx.fill();
  ctx.restore();
  ctx.drawImage(logo, x + pad, y + (height - logoH) / 2, logoW, logoH);
}

function drawVotesPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  votes: number,
  numberSize: number,
  align: 'center' | 'left'
) {
  // Frosted glass panel
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x, y, w, h, h * 0.28);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const numText = votes.toLocaleString();
  const label = votes === 1 ? 'VOTE' : 'VOTES';

  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 ${numberSize}px ${FONT}`;
  const numW = ctx.measureText(numText).width;
  const labelSize = Math.round(numberSize * 0.36);
  ctx.font = `700 ${labelSize}px ${FONT}`;
  setLetterSpacing(ctx, labelSize * 0.14);
  const labelW = ctx.measureText(label).width;
  const gap = numberSize * 0.28;
  const total = numW + gap + labelW;

  const startX = align === 'center' ? x + (w - total) / 2 : x + h * 0.4;
  const baseline = y + h / 2 + numberSize * 0.35;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${numberSize}px ${FONT}`;
  setLetterSpacing(ctx, 0);
  ctx.fillText(numText, startX, baseline);

  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = `700 ${labelSize}px ${FONT}`;
  setLetterSpacing(ctx, labelSize * 0.14);
  ctx.fillText(label, startX + numW + gap, baseline);
  setLetterSpacing(ctx, 0);
}

function drawCta(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  primary: string,
  fontSize: number
) {
  const ink = shade(primary, luminance(primary) > 0.55 ? -0.6 : -0.35);

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.restore();

  // Label
  ctx.fillStyle = ink;
  ctx.font = `800 ${fontSize}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  setLetterSpacing(ctx, fontSize * 0.06);
  const label = 'VOTE NOW';
  const labelW = ctx.measureText(label).width;
  const arrowD = h * 0.52;
  const gap = fontSize * 0.5;
  const total = labelW + gap + arrowD;
  const startX = x + (w - total) / 2;
  ctx.fillText(label, startX, y + h / 2 + 1);
  setLetterSpacing(ctx, 0);

  // Arrow badge
  const ax = startX + labelW + gap + arrowD / 2;
  const ay = y + h / 2;
  ctx.beginPath();
  ctx.arc(ax, ay, arrowD / 2, 0, Math.PI * 2);
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(3, arrowD * 0.09);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const s = arrowD * 0.2;
  ctx.beginPath();
  ctx.moveTo(ax - s, ay);
  ctx.lineTo(ax + s, ay);
  ctx.moveTo(ax + s * 0.2, ay - s * 0.8);
  ctx.lineTo(ax + s, ay);
  ctx.lineTo(ax + s * 0.2, ay + s * 0.8);
  ctx.stroke();
}

function drawPortrait(ctx: CanvasRenderingContext2D, w: number, h: number, data: CardData) {
  drawBackground(ctx, w, h, data.primary);
  const cx = w / 2;
  const maxTextW = w - 160;

  // Header: logo chip (optional) + contest title
  let titleY = 120;
  if (data.logo) {
    drawLogoChip(ctx, data.logo, cx, 64, 84, 'center', 300);
    titleY = 205;
  }
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const title = fitText(ctx, data.contestTitle.toUpperCase(), maxTextW, 800, 30, 22, 4);
  ctx.font = title.font;
  setLetterSpacing(ctx, 4);
  ctx.fillText(title.text, cx + 2, titleY);
  setLetterSpacing(ctx, 0);

  // Small kicker above photo
  const photoR = 255;
  const photoY = 585;
  drawAvatar(ctx, cx, photoY, photoR, data);

  // Name
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const name = fitText(ctx, data.name, maxTextW, 800, 92, 48, 0);
  ctx.font = name.font;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.fillText(name.text, cx, 925);
  ctx.restore();

  // Votes
  drawVotesPanel(ctx, 140, 995, w - 280, 124, data.votes, 70, 'center');

  // CTA
  drawCta(ctx, 140, 1158, w - 280, 100, data.primary, 38);

  // URL
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const url = fitText(ctx, data.url, w - 160, 600, 28, 18, 0);
  ctx.font = url.font;
  ctx.fillText(url.text, cx, 1306);
}

function drawLandscape(ctx: CanvasRenderingContext2D, w: number, h: number, data: CardData) {
  drawBackground(ctx, w, h, data.primary);

  // Avatar on the left
  const photoR = 188;
  const photoX = 60 + photoR + 70;
  drawAvatar(ctx, photoX, h / 2, photoR, data);

  const textX = 560;
  const maxW = w - textX - 60;

  // Contest title
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const title = fitText(ctx, data.contestTitle.toUpperCase(), maxW, 800, 22, 15, 3);
  ctx.font = title.font;
  setLetterSpacing(ctx, 3);
  ctx.fillText(title.text, textX, 100);
  setLetterSpacing(ctx, 0);

  // Accent rule
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  roundRect(ctx, textX, 128, 56, 5, 3);
  ctx.fill();

  // Name
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const name = fitText(ctx, data.name, maxW, 800, 68, 38, 0);
  ctx.font = name.font;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.fillText(name.text, textX, 190);
  ctx.restore();

  // Votes
  drawVotesPanel(ctx, textX, 252, Math.min(maxW, 460), 96, data.votes, 54, 'left');

  // CTA
  drawCta(ctx, textX, 392, 320, 84, data.primary, 28);

  // Logo chip (right of CTA)
  if (data.logo) {
    drawLogoChip(ctx, data.logo, w - 60, 394, 80, 'right', 200);
  }

  // URL
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const url = fitText(ctx, data.url, maxW, 600, 22, 14, 0);
  ctx.font = url.font;
  ctx.fillText(url.text, textX, 530);
}

/* -------------------------------------------------------------------------- */
/*                                   Helpers                                  */
/* -------------------------------------------------------------------------- */

async function loadImageViaFetch(src: string): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  // Fetching the image and drawing from a blob URL avoids "tainted canvas" issues
  // when the remote server doesn't provide permissive CORS headers.
  const res = await fetch(src, { mode: 'cors' });
  if (!res.ok) {
    throw new Error(`Image fetch failed: ${res.status}`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    return { img, cleanup: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  // Bias the crop slightly upward so faces are not cut off
  const sx = (img.width - sw) / 2;
  const sy = Math.max(0, (img.height - sh) * 0.3);
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: number,
  startSize: number,
  minSize: number,
  letterSpacing: number
): { text: string; font: string } {
  let size = startSize;
  setLetterSpacing(ctx, letterSpacing);
  ctx.font = `${weight} ${size}px ${FONT}`;
  while (ctx.measureText(text).width > maxWidth && size > minSize) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${FONT}`;
  }
  let out = text;
  if (ctx.measureText(out).width > maxWidth) {
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    out = `${out.trimEnd()}…`;
  }
  const font = ctx.font;
  setLetterSpacing(ctx, 0);
  return { text: out, font };
}

function setLetterSpacing(ctx: CanvasRenderingContext2D, px: number) {
  try {
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${px}px`;
  } catch {
    // unsupported – ignore
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

function normalizeHex(input: string): string {
  let hex = input.trim().replace('#', '');
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return '#7c3aed';
  return `#${hex.toLowerCase()}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** amount in [-1, 1]: negative darkens towards black, positive lightens towards white */
function shade(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const target = amount < 0 ? 0 : 255;
  const t = Math.abs(amount);
  const mix = (c: number) => Math.round(c + (target - c) * t);
  return `#${[mix(r), mix(g), mix(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
