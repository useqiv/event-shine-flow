import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CheckCircle, XCircle, Loader2, Home, TicketIcon, Vote, Mail, Download } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { QRCodeSVG } from 'qrcode.react';
import confetti from 'canvas-confetti';

interface TicketData {
  id: string;
  qr_code: string;
  guest_name: string;
  guest_email: string;
  quantity: number;
  payment_reference_id?: string | null;
  event: { title: string; venue: string; event_date: string } | null;
  ticket_type: { name: string } | null;
}

const PaymentCallback = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [status, setStatus] = useState<'loading' | 'success' | 'failed' | 'cancelled' | 'pending_fulfillment'>('loading');
  const [ticketData, setTicketData] = useState<TicketData | null>(null);
  const [ticketConfirmed, setTicketConfirmed] = useState<boolean | null>(null);
  const [voteConfirmed, setVoteConfirmed] = useState<boolean | null>(null);
  const [paymentRefs, setPaymentRefs] = useState<{
    transaction_reference?: string;
    gateway_transaction_id?: string;
    gateway_provider_reference?: string;
    gateway_label?: string;
  } | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  
  const rawPaymentStatus = searchParams.get('payment_status') || searchParams.get('status');
  // Normalize because some providers use different casing.
  // (Flutterwave commonly returns `successful` or `completed`.)
  const paymentStatus = rawPaymentStatus ? rawPaymentStatus.toLowerCase() : null;
  const txRef = searchParams.get('tx_ref');

  const isVote = txRef?.startsWith('vote_');
  const isTicket = txRef?.startsWith('ticket_');
  const isGuest = !user;

  const fetchVoteByTxRef = async (transactionRef: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('get-vote-by-txref', {
        body: { tx_ref: transactionRef },
      });

      if (error) {
        console.error('Error fetching vote via function:', error);
        return { hasVote: false, paymentStatus: null as string | null };
      }

      const payload = data as {
        data?: unknown;
        payment_status?: string;
        votes_skipped?: boolean;
        transaction_reference?: string;
        gateway_transaction_id?: string;
        gateway_provider_reference?: string;
        gateway_label?: string;
      } | null;
      const hasVote = Boolean(payload?.data);
      const votesSkipped = payload?.votes_skipped === true || payload?.payment_status === 'fulfilled_no_vote';
      // Treat intentional skip as fulfilled so the user is not told to contact support
      setVoteConfirmed(hasVote || votesSkipped);
      setPaymentRefs({
        transaction_reference: payload?.transaction_reference || transactionRef,
        gateway_transaction_id: payload?.gateway_transaction_id,
        gateway_provider_reference: payload?.gateway_provider_reference,
        gateway_label: payload?.gateway_label,
      });

      return {
        hasVote: hasVote || votesSkipped,
        paymentStatus: payload?.payment_status || null,
      };
    } catch (error) {
      console.error('Error fetching vote:', error);
      return { hasVote: false, paymentStatus: null as string | null };
    }
  };

  useEffect(() => {
    let cancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;

    const celebrate = () => {
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
      });
    };

    const pollVoteFulfillment = async (transactionRef: string) => {
      // Charge succeeded; keep polling until the vote row appears (IPN/GET race).
      const maxAttempts = 15;
      const delayMs = 2000;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (cancelled) return;
        setStatus('pending_fulfillment');
        const result = await fetchVoteByTxRef(transactionRef);
        if (cancelled) return;

        if (result.hasVote) {
          setStatus('success');
          celebrate();
          return;
        }

        if (result.paymentStatus === 'failed') {
          setVoteConfirmed(false);
          setStatus('success'); // payment taken; show support message via voteConfirmed === false
          return;
        }

        if (attempt < maxAttempts) {
          await new Promise((resolve) => {
            pollTimer = setTimeout(resolve, delayMs);
          });
        }
      }

      if (!cancelled) {
        setVoteConfirmed(false);
        setStatus('success');
      }
    };

    // Determine status from URL params
    if (
      paymentStatus === 'successful' ||
      paymentStatus === 'success' ||
      paymentStatus === 'completed' ||
      paymentStatus === 'pending_fulfillment'
    ) {
      if (isVote && txRef) {
        void pollVoteFulfillment(txRef);
      } else if (isTicket && txRef) {
        setStatus(paymentStatus === 'pending_fulfillment' ? 'pending_fulfillment' : 'success');
        if (paymentStatus !== 'pending_fulfillment') celebrate();
        void fetchTicketByTxRef(txRef);
      } else {
        setStatus('success');
        celebrate();
      }
    } else if (paymentStatus === 'cancelled') {
      setStatus('cancelled');
    } else if (paymentStatus === 'failed') {
      setStatus('failed');
    } else {
      // Default to loading briefly, then check
      const timer = setTimeout(() => {
        if (!paymentStatus) {
          setStatus('failed');
        }
      }, 2000);
      return () => clearTimeout(timer);
    }

    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [paymentStatus, isTicket, isVote, txRef]);

  const fetchTicketByTxRef = async (transactionRef: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('get-ticket-by-txref', {
        body: { tx_ref: transactionRef },
      });

      if (error) {
        console.error('Error fetching ticket via function:', error);
        setTicketConfirmed(false);
        return;
      }

      const payload = data as {
        data?: TicketData | null;
        payment_status?: string;
        transaction_reference?: string;
        gateway_transaction_id?: string;
        gateway_provider_reference?: string;
        gateway_label?: string;
      } | null;

      const ticket = payload?.data;
      const hasTicket = Boolean(ticket);
      setTicketConfirmed(hasTicket);

      if (ticket) {
        setTicketData(ticket);
      } else {
        console.log('No ticket found for tx_ref:', transactionRef);
      }

      setPaymentRefs({
        transaction_reference: payload?.transaction_reference || transactionRef,
        gateway_transaction_id: payload?.gateway_transaction_id,
        gateway_provider_reference: payload?.gateway_provider_reference,
        gateway_label: payload?.gateway_label,
      });

      if (!hasTicket && payload?.payment_status === 'pending') {
        setStatus('pending_fulfillment');
      }
    } catch (error) {
      console.error('Error fetching ticket:', error);
      setTicketConfirmed(false);
    }
  };

  // HTML escape function to prevent XSS in print window
  const escapeHtml = (str: string | null | undefined): string => {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  };

  const downloadTicket = () => {
    if (!ticketData) return;
    
    setIsDownloading(true);
    
    const eventDate = ticketData.event?.event_date 
      ? new Date(ticketData.event.event_date).toLocaleDateString('en-US', { 
          weekday: 'long', 
          year: 'numeric', 
          month: 'long', 
          day: 'numeric' 
        })
      : 'TBA';
    
    const eventTime = ticketData.event?.event_date 
      ? new Date(ticketData.event.event_date).toLocaleTimeString('en-US', { 
          hour: '2-digit', 
          minute: '2-digit' 
        })
      : 'TBA';

    // For guests: show "Name (email)". For logged-in users: email is more reliable.
    const ticketHolderDisplay = isGuest
      ? `${escapeHtml(ticketData.guest_name) || 'Guest'}${ticketData.guest_email ? ` (${escapeHtml(ticketData.guest_email)})` : ''}`
      : (escapeHtml(ticketData.guest_email) || escapeHtml(ticketData.guest_name) || 'Guest');

    const transactionRef =
      paymentRefs?.transaction_reference ||
      ticketData.payment_reference_id ||
      txRef ||
      '';

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      setIsDownloading(false);
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Ticket - ${ticketData.event?.title}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { 
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
              padding: 20px;
              background: #f5f5f5;
            }
            .ticket {
              width: 100%;
              max-width: 400px;
              margin: 0 auto;
              border: 2px solid #f05a28;
              border-radius: 12px;
              overflow: hidden;
              display: flex;
              flex-direction: column;
              background: #fff;
            }
            .qr-section {
              background: linear-gradient(135deg, #f05a28 0%, #ff8c5a 100%);
              padding: 32px;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
            }
            .qr-code {
              width: 380px;
              height: 380px;
              background: white;
              border-radius: 12px;
              padding: 12px;
              display: flex;
              align-items: center;
              justify-content: center;
            }
            .qr-code svg { width: 100%; height: 100%; }
            .qr-label { 
              font-size: 11px; 
              color: white; 
              margin-top: 10px; 
              text-align: center;
              opacity: 0.9;
            }
            .info-section {
              padding: 20px;
            }
            .event-title { 
              font-size: 18px; 
              font-weight: 700;
              color: #1f1f1f;
              margin-bottom: 4px;
              text-align: center;
            }
            .ticket-type { 
              font-size: 13px; 
              color: #f05a28;
              font-weight: 600;
              text-align: center;
              margin-bottom: 16px;
              padding-bottom: 16px;
              border-bottom: 1px dashed #e5e7eb;
            }
            .details-grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 12px;
            }
            .detail-item { }
            .detail-label {
              font-size: 10px;
              color: #9ca3af;
              text-transform: uppercase;
              letter-spacing: 0.5px;
            }
            .detail-value {
              font-size: 13px;
              color: #1f1f1f;
              font-weight: 500;
            }
            .full-width { grid-column: 1 / -1; }
            .footer-row {
              display: flex;
              justify-content: space-between;
              margin-top: 16px;
              padding-top: 12px;
              border-top: 1px solid #eee;
              font-size: 11px;
              color: #666;
            }
            @media print {
              body { padding: 0; background: white; }
              .ticket { box-shadow: none; border: 2px solid #f05a28; }
            }
          </style>
        </head>
        <body>
          <div class="ticket">
            <div class="qr-section">
              <div style="display:flex;align-items:center;justify-content:space-between;width:100%;margin-bottom:12px;">
                <img src="/logo.png" alt="Useqiv" style="height:32px;" onerror="this.style.display='none'" />
                <span style="color:white;font-size:12px;font-weight:600;opacity:0.9;">Powered by Useqiv</span>
              </div>
              <div class="qr-code">
                ${document.getElementById('guest-ticket-qr-print')?.innerHTML || ''}
              </div>
              <p class="qr-label">Scan for entry</p>
            </div>
            <div class="info-section">
              <div class="event-title">${escapeHtml(ticketData.event?.title)}</div>
              <div class="ticket-type">${escapeHtml(ticketData.ticket_type?.name)} × ${ticketData.quantity}</div>
              <div class="details-grid">
                <div class="detail-item full-width">
                  <div class="detail-label">Ticket Holder</div>
                  <div class="detail-value">${ticketHolderDisplay}</div>
                </div>
                <div class="detail-item">
                  <div class="detail-label">Date</div>
                  <div class="detail-value">${escapeHtml(eventDate)}</div>
                </div>
                <div class="detail-item">
                  <div class="detail-label">Time</div>
                  <div class="detail-value">${escapeHtml(eventTime)}</div>
                </div>
                <div class="detail-item full-width">
                  <div class="detail-label">Venue</div>
                  <div class="detail-value">${escapeHtml(ticketData.event?.venue)}</div>
                </div>
              </div>
              <div class="footer-row">
                <span>Ref: ${escapeHtml(transactionRef)}</span>
                <span>Useqiv</span>
              </div>
            </div>
          </div>
          <script>window.onload = function() { window.print(); }</script>
        </body>
      </html>
    `);
    printWindow.document.close();
    setIsDownloading(false);
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          {status === 'loading' && (
            <>
              <div className="mx-auto mb-4">
                <Loader2 className="h-16 w-16 text-primary animate-spin" />
              </div>
              <CardTitle>Processing Payment...</CardTitle>
              <CardDescription>Please wait while we confirm your payment</CardDescription>
            </>
          )}

          {status === 'success' && (
            <>
              <div className="mx-auto mb-4">
                <CheckCircle className="h-16 w-16 text-green-500" />
              </div>
              <CardTitle className="text-green-600">Payment Successful!</CardTitle>
              <CardDescription>
                {isVote && voteConfirmed === false
                  ? 'Your payment was received. If your votes are not visible shortly, contact support with your transaction reference.'
                  : isVote
                  ? 'Your votes have been recorded successfully'
                  : isTicket && ticketConfirmed === false
                  ? 'Your payment was received. If your ticket is not visible shortly, contact support with your transaction reference.'
                  : isTicket
                  ? 'Your tickets have been purchased successfully'
                  : 'Your payment has been processed successfully'
                }
              </CardDescription>
            </>
          )}

          {status === 'pending_fulfillment' && (
            <>
              <div className="mx-auto mb-4">
                <Loader2 className="h-16 w-16 text-amber-500 animate-spin" />
              </div>
              <CardTitle className="text-amber-600">Payment received</CardTitle>
              <CardDescription>
                Your payment succeeded. We are still recording your {isVote ? 'vote' : 'ticket'} — this usually completes within a minute.
                Contact support with your transaction reference below if it does not appear shortly.
              </CardDescription>
            </>
          )}

          {status === 'failed' && (
            <>
              <div className="mx-auto mb-4">
                <XCircle className="h-16 w-16 text-destructive" />
              </div>
              <CardTitle className="text-destructive">Payment Failed</CardTitle>
              <CardDescription>
                We couldn't process your payment. Please try again or contact support.
              </CardDescription>
            </>
          )}

          {status === 'cancelled' && (
            <>
              <div className="mx-auto mb-4">
                <XCircle className="h-16 w-16 text-muted-foreground" />
              </div>
              <CardTitle>Payment Cancelled</CardTitle>
              <CardDescription>
                You cancelled the payment. No charges were made.
              </CardDescription>
            </>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {(txRef || paymentRefs?.transaction_reference) && (
            <div className="bg-muted p-3 rounded-lg space-y-2">
              <div>
                <p className="text-xs text-muted-foreground">Transaction Reference</p>
                <p className="font-mono text-sm break-all">
                  {paymentRefs?.transaction_reference || txRef}
                </p>
              </div>
              {paymentRefs?.gateway_transaction_id && (
                <div>
                  <p className="text-xs text-muted-foreground">
                    {paymentRefs.gateway_label
                      ? `Payment ID (${paymentRefs.gateway_label})`
                      : 'Payment ID'}
                  </p>
                  <p className="font-mono text-sm break-all">{paymentRefs.gateway_transaction_id}</p>
                </div>
              )}
              {paymentRefs?.gateway_provider_reference && (
                <div>
                  <p className="text-xs text-muted-foreground">Provider Reference</p>
                  <p className="font-mono text-sm break-all">{paymentRefs.gateway_provider_reference}</p>
                </div>
              )}
            </div>
          )}

          {/* Ticket success with QR code and download option */}
          {status === 'success' && isTicket && ticketData && (
            <div className="bg-primary/10 border border-primary/20 p-4 rounded-lg">
              {isGuest && (
                <div className="text-center mb-4">
                  <Mail className="h-8 w-8 text-primary mx-auto mb-2" />
                  <p className="text-sm font-medium">Check your email!</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Your ticket details and QR code have been sent to your email address.
                  </p>
                </div>
              )}
              
              <div className={isGuest ? "border-t border-primary/20 pt-4 mt-4" : ""}>
                <div className="flex justify-center mb-3">
                  <div className="bg-background p-3 rounded-lg">
                    <div id="guest-ticket-qr" aria-hidden="true">
                      <QRCodeSVG value={ticketData.qr_code} size={120} />
                    </div>
                    {/* Hidden, high-res QR used by the print/download popup */}
                    <div id="guest-ticket-qr-print" className="sr-only" aria-hidden="true">
                      <QRCodeSVG value={ticketData.qr_code} size={380} level="H" includeMargin />
                    </div>
                  </div>
                </div>
                <p className="text-xs text-center text-muted-foreground mb-1">
                  {ticketData.event?.title}
                </p>
                <p className="text-sm text-center font-medium mb-3">
                  {ticketData.ticket_type?.name} × {ticketData.quantity}
                </p>
                <Button 
                  onClick={downloadTicket} 
                  variant="outline" 
                  className="w-full"
                  disabled={isDownloading}
                >
                  <Download className="mr-2 h-4 w-4" />
                  {isDownloading ? 'Preparing...' : 'Download Ticket'}
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {/* Authenticated user - show View My Votes */}
            {status === 'success' && isVote && !isGuest && (
              <Button onClick={() => navigate('/my-votes')} className="w-full">
                <Vote className="mr-2 h-4 w-4" />
                View My Votes
              </Button>
            )}

            {/* Authenticated user - show View My Tickets */}
            {status === 'success' && isTicket && !isGuest && (
              <Button onClick={() => navigate('/my-tickets')} className="w-full">
                <TicketIcon className="mr-2 h-4 w-4" />
                View My Tickets
              </Button>
            )}

            {/* Guest user - prompt to sign up to manage tickets */}
            {status === 'success' && isTicket && isGuest && (
              <Button onClick={() => navigate('/auth')} variant="outline" className="w-full">
                Sign Up to Manage Tickets
              </Button>
            )}

            {(status === 'failed' || status === 'cancelled') && (
              <Button onClick={() => navigate(-1)} className="w-full">
                Try Again
              </Button>
            )}

            <Button variant="outline" onClick={() => navigate('/')} className="w-full">
              <Home className="mr-2 h-4 w-4" />
              Go to Homepage
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default PaymentCallback;
