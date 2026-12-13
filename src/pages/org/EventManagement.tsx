import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { AFRICAN_COUNTRIES, detectCountryFromText } from '@/lib/africanCountries';
import OrganizationLayout from '@/components/layout/OrganizationLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CustomSlugInput, validateCustomSlug } from '@/components/ui/custom-slug-input';
import { ImageUpload } from '@/components/ui/image-upload';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import CurrencySelector, { getCurrencySymbol, formatCurrency } from '@/components/ui/currency-selector';
import { useEvent } from '@/hooks/useEvents';
import { useUpdateEvent, useCreateTicketType, useEventTicketTypes, useEventTickets, useQRScanLogs, useOrganizationSettings } from '@/hooks/useOrganization';
import { useEventRevenueByCurrency } from '@/hooks/useEventRevenueByCurrency';
import MultiCurrencyRevenueSummary from '@/components/org/MultiCurrencyRevenueSummary';
import {
  applyCommissionToRevenueByCurrency,
  getActiveRevenueCurrencies,
  hasMultipleRevenueCurrencies,
} from '@/lib/revenueByCurrency';
import { SocialAutoPostManager } from '@/components/org/SocialAutoPostManager';
import EntityTransactionHistory from '@/components/org/EntityTransactionHistory';
import EditTicketTypeDialog from '@/components/org/EditTicketTypeDialog';
import AttendanceReportExport from '@/components/org/AttendanceReportExport';
import EventPayoutRequest from '@/components/org/EventPayoutRequest';
import { LiveStreamEmbed } from '@/components/live/LiveStreamEmbed';
import { Calendar, Ticket, Users, PlusCircle, QrCode, Download, ArrowLeft, Copy, MapPin, Banknote, Save, Megaphone, Pencil, TrendingUp, Info, Video, Globe, Lock, Eye, Code } from 'lucide-react';
import { EventEmbedGenerator } from '@/components/org/EventEmbedGenerator';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { exportToCsv, formatDateForExport, formatCurrencyForExport } from '@/lib/exportCsv';
import { getEventShareUrl } from '@/lib/urlHelpers';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fetchPlatformCommissionSettings } from '@/lib/platformCommission';
import { useAuth } from '@/contexts/AuthContext';
const categories = [
  'Music', 'Party', 'Conference', 'Workshop', 'Sports',
  'Festival', 'Networking', 'Concert', 'Exhibition', 'Other'
];

const EventManagement = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { data: event, isLoading } = useEvent(id || '');
  const { data: ticketTypes, isLoading: ticketTypesLoading } = useEventTicketTypes(id || '');
  const { data: tickets, isLoading: ticketsLoading } = useEventTickets(id || '');
  const { data: scanLogs } = useQRScanLogs(id);
  const { data: orgSettings } = useOrganizationSettings();
  const updateEvent = useUpdateEvent();
  const createTicketType = useCreateTicketType();

  // Fetch commission rates
  const { data: orgApproval } = useQuery({
    queryKey: ['org-approval-commission', user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data, error } = await supabase
        .from('organization_approvals')
        .select('ticket_commission_rate, special_commission_rate')
        .eq('organization_id', user.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });

  const { data: platformSettings } = useQuery({
    queryKey: ['platform-commission-settings'],
    queryFn: fetchPlatformCommissionSettings,
  });

  const platformTicketCommission = platformSettings?.ticket_commission_percentage || platformSettings?.platform_commission_percentage || 10;
  const ticketCommission = orgApproval?.ticket_commission_rate ?? orgApproval?.special_commission_rate ?? platformTicketCommission;
  const { grossByCurrency: eventGrossByCurrency } = useEventRevenueByCurrency(id);
  const netByCurrency = applyCommissionToRevenueByCurrency(eventGrossByCurrency, ticketCommission);
  const eventCurrency = (event as any)?.currency || 'NGN';
  const primaryCurrency = getActiveRevenueCurrencies(eventGrossByCurrency, eventCurrency)[0];
  const totalRevenue = eventGrossByCurrency[primaryCurrency] || 0;
  const netRevenue = netByCurrency[primaryCurrency] || 0;
  const multiCurrencyRevenue = hasMultipleRevenueCurrencies(eventGrossByCurrency);
  const commissionDeducted = totalRevenue - netRevenue;
  const [isAddTicketTypeOpen, setIsAddTicketTypeOpen] = useState(false);
  const [editingTicketType, setEditingTicketType] = useState<any>(null);
  const [newTicketType, setNewTicketType] = useState({
    name: '',
    price: '',
    quantity_available: '',
    description: '',
  });
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    category: '',
    image_url: '',
    logo_url: '',
    event_date: '',
    venue: '',
    address: '',
    country: '',
    custom_slug: '',
    stream_url: '',
    stream_platform: 'youtube' as 'youtube' | 'twitch' | 'custom',
    is_private: false,
  });

  // Helper to convert UTC date to local datetime-local format
  const toLocalDateTimeString = (utcDateString: string): string => {
    const date = new Date(utcDateString);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  };

  // Initialize edit form when event data loads
  useEffect(() => {
    if (event) {
      setEditForm({
        title: event.title || '',
        description: event.description || '',
        category: event.category || '',
        image_url: event.image_url || '',
        logo_url: (event as any).logo_url || '',
        event_date: event.event_date ? toLocalDateTimeString(event.event_date) : '',
        venue: event.venue || '',
        address: event.address || '',
        country: (event as any).country || '',
        custom_slug: (event as any).custom_slug || '',
        stream_url: (event as any).stream_url || '',
        stream_platform: (event as any).stream_platform || 'youtube',
        is_private: (event as any).is_private || false,
      });
    }
  }, [event]);

  const handleSaveEventDetails = async () => {
    if (!event) return;
    
    // Validate custom slug if provided
    const slugError = validateCustomSlug(editForm.custom_slug);
    if (slugError) {
      toast.error(slugError);
      return;
    }
    
    try {
      await updateEvent.mutateAsync({
        id: event.id,
        ...editForm,
        event_date: editForm.event_date ? new Date(editForm.event_date).toISOString() : event.event_date,
        custom_slug: editForm.custom_slug || null,
        stream_url: editForm.stream_url || null,
        stream_platform: editForm.stream_platform || 'youtube',
      });
      toast.success('Event details updated successfully');
    } catch (error) {
      console.error('Failed to update event:', error);
    }
  };

  const handleAddTicketType = async () => {
    if (!id || !newTicketType.name || !newTicketType.price || !newTicketType.quantity_available) return;
    
    try {
      await createTicketType.mutateAsync({
        event_id: id,
        name: newTicketType.name,
        price: Number(newTicketType.price),
        currency: (event as any)?.currency || 'NGN',
        quantity_available: Number(newTicketType.quantity_available),
        description: newTicketType.description,
      });
      setIsAddTicketTypeOpen(false);
      setNewTicketType({ name: '', price: '', quantity_available: '', description: '' });
    } catch (error) {
      console.error('Failed to add ticket type:', error);
    }
  };

  const handleCopyLink = () => {
    const url = getEventShareUrl((event as any)?.custom_slug || id!, true);
    navigator.clipboard.writeText(url);
    toast.success('Event link copied to clipboard!');
  };

  const handleToggleActive = async () => {
    if (!event) return;
    await updateEvent.mutateAsync({
      id: event.id,
      is_active: !event.is_active,
    });
  };

  const handleExportAttendees = () => {
    if (!tickets || tickets.length === 0) {
      toast.error('No attendees to export');
      return;
    }

    const headers = [
      { key: 'guest_name', label: 'Name' },
      { key: 'guest_email', label: 'Email' },
      { key: 'ticket_types.name', label: 'Ticket Type' },
      { key: 'quantity', label: 'Quantity' },
      { key: 'amount_paid', label: 'Amount Paid' },
      { key: 'payment_method', label: 'Payment Method' },
      { key: 'status', label: 'Status' },
      { key: 'created_at', label: 'Purchase Date' },
      { key: 'qr_code', label: 'QR Code' },
    ];

    const exportData = tickets.map((t: any) => ({
      ...t,
      amount_paid: formatCurrencyForExport(Number(t.base_amount ?? t.amount_paid ?? 0)),
      created_at: formatDateForExport(t.created_at),
    }));

    exportToCsv(exportData, `${event?.title || 'event'}-attendees-${format(new Date(), 'yyyy-MM-dd')}`, headers);
    toast.success('Attendee list exported successfully');
  };

  const handleExportScanLogs = () => {
    if (!scanLogs || scanLogs.length === 0) {
      toast.error('No scan logs to export');
      return;
    }

    const headers = [
      { key: 'tickets.ticket_types.name', label: 'Ticket Type' },
      { key: 'scan_result', label: 'Result' },
      { key: 'scanned_at', label: 'Scanned At' },
    ];

    const exportData = scanLogs.map((log: any) => ({
      ...log,
      scanned_at: formatDateForExport(log.scanned_at),
    }));

    exportToCsv(exportData, `${event?.title || 'event'}-scan-logs-${format(new Date(), 'yyyy-MM-dd')}`, headers);
    toast.success('Scan logs exported successfully');
  };

  const totalTicketsSold = ticketTypes?.reduce((sum: number, t: any) => sum + (t.quantity_sold || 0), 0) || 0;

  if (isLoading) {
    return (
      <OrganizationLayout>
        <div className="space-y-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-64" />
        </div>
      </OrganizationLayout>
    );
  }

  if (!event) {
    return (
      <OrganizationLayout>
        <div className="text-center py-16">
          <p className="text-muted-foreground">Event not found</p>
          <Link to="/org/events">
            <Button variant="link">Back to Events</Button>
          </Link>
        </div>
      </OrganizationLayout>
    );
  }

  return (
    <OrganizationLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <Link to="/org/events">
              <Button variant="ghost" size="icon" className="shrink-0">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-foreground truncate">{event.title}</h1>
              <p className="text-sm text-muted-foreground truncate">
                {format(new Date(event.event_date), 'MMM d, yyyy • h:mm a')} • {event.venue}
              </p>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Link to={`/org/events/${id}/marketing`}>
              <Button variant="outline" size="sm">
                <Megaphone className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Marketing</span>
              </Button>
            </Link>
            <Link to={`/org/events/${id}/checkin`}>
              <Button variant="outline" size="sm">
                <Users className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Check-in</span>
              </Button>
            </Link>
            <Link to={`/org/events/${id}/scanner`}>
              <Button variant="outline" size="sm">
                <QrCode className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Scanner</span>
              </Button>
            </Link>
            <Button variant="outline" size="sm" onClick={handleCopyLink}>
              <Copy className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Copy Link</span>
            </Button>
            <Button
              size="sm"
              variant={event.is_active ? "destructive" : "default"}
              onClick={handleToggleActive}
            >
              {event.is_active ? 'Deactivate' : 'Activate'}
            </Button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Tickets Sold</p>
                  <p className="text-2xl font-bold">{totalTicketsSold.toLocaleString()}</p>
                </div>
                <Ticket className="h-8 w-8 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
          <Card className="col-span-2 lg:col-span-1">
            <CardContent className="pt-6">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <MultiCurrencyRevenueSummary
                    grossByCurrency={eventGrossByCurrency}
                    commissionRatePercent={ticketCommission}
                    listingCurrency={eventCurrency}
                    size="sm"
                  />
                </div>
                <Banknote className="h-8 w-8 text-muted-foreground shrink-0" />
              </div>
            </CardContent>
          </Card>
          <Card className="border-green-200 dark:border-green-800 col-span-2 lg:col-span-1">
            <CardContent className="pt-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <p className="text-sm text-muted-foreground">
                      {multiCurrencyRevenue ? `Withdraw (${primaryCurrency})` : 'Net Revenue'}
                    </p>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger>
                          <Info className="h-3 w-3 text-muted-foreground" />
                        </TooltipTrigger>
                        <TooltipContent>
                          <p className="text-xs">
                            {ticketCommission}% commission deducted per currency.
                            {multiCurrencyRevenue ? ' Use Wallet for other currencies.' : ''}
                            {commissionDeducted > 0 && !multiCurrencyRevenue
                              ? ` Deducted: ${formatCurrency(commissionDeducted, primaryCurrency)}`
                              : ''}
                          </p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  {!multiCurrencyRevenue && (
                    <p className="text-xl sm:text-2xl font-bold text-green-600 dark:text-green-400 tabular-nums break-words">
                      {formatCurrency(netRevenue, primaryCurrency)}
                    </p>
                  )}
                  {netRevenue > 0 && (
                    <EventPayoutRequest
                      mode="dialog"
                      netRevenue={netRevenue}
                      currency={primaryCurrency}
                      itemType="event"
                      itemTitle={event.title}
                      triggerVariant="outline"
                      triggerSize="sm"
                      triggerClassName="w-full mt-2"
                    />
                  )}
                </div>
                <TrendingUp className="h-8 w-8 shrink-0 text-green-600 dark:text-green-400 hidden sm:block" />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Check-ins</p>
                  <p className="text-2xl font-bold">{scanLogs?.length || 0}</p>
                </div>
                <QrCode className="h-8 w-8 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="tickets" className="space-y-4">
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <TabsList className="w-max sm:w-auto">
              <TabsTrigger value="tickets">Tickets</TabsTrigger>
              <TabsTrigger value="attendees">Attendees</TabsTrigger>
              <TabsTrigger value="transactions">Transactions</TabsTrigger>
              <TabsTrigger value="scans">Scans</TabsTrigger>
              <TabsTrigger value="payout">Payout</TabsTrigger>
              <TabsTrigger value="marketing">Marketing</TabsTrigger>
              <TabsTrigger value="settings">Settings</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="tickets" className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-semibold">Ticket Types ({ticketTypes?.length || 0})</h2>
              <Dialog open={isAddTicketTypeOpen} onOpenChange={setIsAddTicketTypeOpen}>
                <DialogTrigger asChild>
                  <Button>
                    <PlusCircle className="mr-2 h-4 w-4" />
                    Add Ticket Type
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Add Ticket Type</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Name *</Label>
                      <Input
                        placeholder="e.g., VIP, Regular, Early Bird"
                        value={newTicketType.name}
                        onChange={(e) => setNewTicketType(prev => ({ ...prev, name: e.target.value }))}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Price ({getCurrencySymbol((event as any)?.currency || 'NGN')}) *</Label>
                        <Input
                          type="number"
                          placeholder="0"
                          min="0"
                          step="0.01"
                          value={newTicketType.price}
                          onChange={(e) => setNewTicketType(prev => ({ ...prev, price: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Quantity *</Label>
                        <Input
                          type="number"
                          placeholder="100"
                          value={newTicketType.quantity_available}
                          onChange={(e) => setNewTicketType(prev => ({ ...prev, quantity_available: e.target.value }))}
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Description</Label>
                      <Input
                        placeholder="What's included..."
                        value={newTicketType.description}
                        onChange={(e) => setNewTicketType(prev => ({ ...prev, description: e.target.value }))}
                      />
                    </div>
                    <Button onClick={handleAddTicketType} className="w-full" disabled={createTicketType.isPending}>
                      {createTicketType.isPending ? 'Adding...' : 'Add Ticket Type'}
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </div>

            {ticketTypesLoading ? (
              <div className="space-y-4">
                {[1, 2].map((i) => (
                  <Skeleton key={i} className="h-24" />
                ))}
              </div>
            ) : ticketTypes && ticketTypes.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {ticketTypes.map((ticketType: any) => (
                  <Card key={ticketType.id} className="relative group">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => setEditingTicketType(ticketType)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between mb-2">
                        <h3 className="font-semibold">{ticketType.name}</h3>
                        <Badge variant="outline">
                          {ticketType.quantity_sold}/{ticketType.quantity_available}
                        </Badge>
                      </div>
                      <p className="text-2xl font-bold text-primary">{formatCurrency(Number(ticketType.price), ticketType.currency || 'NGN')}</p>
                      {ticketType.description && (
                        <p className="text-sm text-muted-foreground mt-2">{ticketType.description}</p>
                      )}
                      <div className="mt-3 bg-secondary/50 rounded-full h-2">
                        <div 
                          className="bg-primary rounded-full h-2 transition-all"
                          style={{ width: `${(ticketType.quantity_sold / ticketType.quantity_available) * 100}%` }}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground mt-2 text-center">
                        {ticketType.quantity_available - ticketType.quantity_sold} remaining
                      </p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="py-8 text-center">
                  <Ticket className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                  <p className="text-muted-foreground">No ticket types yet. Add your first ticket type to start selling.</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="attendees">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <CardTitle>Attendees ({tickets?.length || 0})</CardTitle>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={handleExportAttendees}>
                      <Download className="mr-2 h-4 w-4" />
                      Quick CSV
                    </Button>
                    <AttendanceReportExport eventId={id!} eventTitle={event.title} />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {ticketsLoading ? (
                  <Skeleton className="h-48" />
                ) : tickets && tickets.length > 0 ? (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Name</TableHead>
                          <TableHead>Email</TableHead>
                          <TableHead>Ticket Type</TableHead>
                          <TableHead>Amount</TableHead>
                          <TableHead>Date</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {tickets.map((ticket: any) => (
                          <TableRow key={ticket.id}>
                            <TableCell>{ticket.guest_name || ticket.profiles?.full_name || 'N/A'}</TableCell>
                            <TableCell>{ticket.guest_email || ticket.profiles?.email || 'N/A'}</TableCell>
                            <TableCell>{ticket.ticket_types?.name}</TableCell>
                            <TableCell>{formatCurrency(Number(ticket.base_amount ?? ticket.amount_paid ?? 0), ticket.paid_currency || ticket.ticket_types?.currency || eventCurrency)}</TableCell>
                            <TableCell>{format(new Date(ticket.created_at), 'MMM d, yyyy')}</TableCell>
                            <TableCell>
                              <Badge variant={ticket.status === 'active' ? 'default' : 'secondary'}>
                                {ticket.status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <p className="text-center text-muted-foreground py-8">No attendees yet</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="scans">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>QR Scan Logs</CardTitle>
                    <CardDescription>Track check-ins at your event</CardDescription>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleExportScanLogs}>
                    <Download className="mr-2 h-4 w-4" />
                    Export CSV
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {scanLogs && scanLogs.length > 0 ? (
                  <div className="space-y-2">
                    {scanLogs.map((log: any) => (
                      <div key={log.id} className="flex items-center justify-between p-3 rounded-lg bg-secondary/30">
                        <div>
                          <p className="font-medium">{log.tickets?.ticket_types?.name || 'Ticket'}</p>
                          <p className="text-sm text-muted-foreground">
                            {format(new Date(log.scanned_at), 'MMM d, yyyy • h:mm a')}
                          </p>
                        </div>
                        <Badge variant={log.scan_result === 'success' ? 'default' : 'destructive'}>
                          {log.scan_result}
                        </Badge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-center text-muted-foreground py-8">No scans recorded yet</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="transactions">
            <EntityTransactionHistory
              entityType="event"
              entityId={id || ''}
              currency={eventCurrency}
            />
          </TabsContent>

          <TabsContent value="payout" className="space-y-6">
            <EventPayoutRequest
              netRevenue={netRevenue}
              currency={primaryCurrency}
              itemType="event"
              itemTitle={event.title}
            />
          </TabsContent>

          <TabsContent value="marketing" className="space-y-6">
            <SocialAutoPostManager entityId={id!} entityType="event" entityTitle={event.title} />
          </TabsContent>

          <TabsContent value="settings" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Event Details</CardTitle>
                <CardDescription>Update your event information</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-title">Event Title *</Label>
                  <Input
                    id="edit-title"
                    value={editForm.title}
                    onChange={(e) => setEditForm(prev => ({ ...prev, title: e.target.value }))}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-description">Description</Label>
                  <Textarea
                    id="edit-description"
                    rows={4}
                    value={editForm.description}
                    onChange={(e) => setEditForm(prev => ({ ...prev, description: e.target.value }))}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-category">Category *</Label>
                  <Select
                    value={editForm.category}
                    onValueChange={(value) => setEditForm(prev => ({ ...prev, category: value }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((cat) => (
                        <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <ImageUpload
                  bucket="event-images"
                  value={editForm.image_url}
                  onChange={(url) => setEditForm(prev => ({ ...prev, image_url: url }))}
                  label="Event Banner Image"
                />

                <ImageUpload
                  bucket="event-images"
                  value={editForm.logo_url}
                  onChange={(url) => setEditForm(prev => ({ ...prev, logo_url: url }))}
                  label="Event Logo"
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Date & Location</CardTitle>
                <CardDescription>Update event schedule and venue</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-event-date">Event Date & Time *</Label>
                  <Input
                    id="edit-event-date"
                    type="datetime-local"
                    value={editForm.event_date}
                    onChange={(e) => setEditForm(prev => ({ ...prev, event_date: e.target.value }))}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Country</Label>
                  <Select
                    value={editForm.country}
                    onValueChange={(value) => setEditForm(prev => ({ ...prev, country: value }))}
                  >
                    <SelectTrigger>
                      <Globe className="h-4 w-4 mr-2" />
                      <SelectValue placeholder="Select country" />
                    </SelectTrigger>
                    <SelectContent>
                      {AFRICAN_COUNTRIES.map((country) => (
                        <SelectItem key={country} value={country}>{country}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-venue">Venue Name *</Label>
                  <Input
                    id="edit-venue"
                    value={editForm.venue}
                    onChange={(e) => setEditForm(prev => ({ ...prev, venue: e.target.value }))}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-address">Full Address</Label>
                  <Textarea
                    id="edit-address"
                    rows={2}
                    value={editForm.address}
                    onChange={(e) => setEditForm(prev => ({ ...prev, address: e.target.value }))}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Custom URL</CardTitle>
                <CardDescription>Set a custom URL for your event</CardDescription>
              </CardHeader>
              <CardContent>
                <CustomSlugInput
                  value={editForm.custom_slug}
                  onChange={(value) => setEditForm(prev => ({ ...prev, custom_slug: value }))}
                  entityType="event"
                />
              </CardContent>
            </Card>

            {/* Live Stream */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Video className="h-5 w-5" />
                  Live Stream
                </CardTitle>
                <CardDescription>
                  Embed a YouTube or Twitch live stream for your event
                </CardDescription>
              </CardHeader>
              <CardContent>
                <LiveStreamEmbed
                  streamUrl={editForm.stream_url}
                  platform={editForm.stream_platform}
                  isEditable={true}
                  onStreamChange={(url, platform) => setEditForm(prev => ({ 
                    ...prev, 
                    stream_url: url, 
                    stream_platform: platform 
                  }))}
                />
              </CardContent>
            </Card>

            {/* Visibility */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {editForm.is_private ? <Lock className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  Event Visibility
                </CardTitle>
                <CardDescription>
                  Control who can discover your event
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <p className="text-sm font-medium">
                      {editForm.is_private ? 'Private Event' : 'Public Event'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {editForm.is_private 
                        ? 'Only people with the direct link can access this event. It won\'t appear in public listings or search results.'
                        : 'This event is visible to everyone in public listings and search results.'}
                    </p>
                  </div>
                  <Select
                    value={editForm.is_private ? 'private' : 'public'}
                    onValueChange={(value) => setEditForm(prev => ({ ...prev, is_private: value === 'private' }))}
                  >
                    <SelectTrigger className="w-[130px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="public">
                        <span className="flex items-center gap-2"><Eye className="h-3 w-3" /> Public</span>
                      </SelectItem>
                      <SelectItem value="private">
                        <span className="flex items-center gap-2"><Lock className="h-3 w-3" /> Private</span>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            {/* Embed Code Generator */}
            {event && (
              <EventEmbedGenerator eventId={event.id} eventTitle={event.title} />
            )}

            <div className="flex justify-end">
              <Button onClick={handleSaveEventDetails} disabled={updateEvent.isPending}>
                <Save className="mr-2 h-4 w-4" />
                {updateEvent.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </TabsContent>
        </Tabs>
        {/* Edit Ticket Type Dialog */}
        <EditTicketTypeDialog
          ticketType={editingTicketType}
          open={!!editingTicketType}
          onOpenChange={(open) => !open && setEditingTicketType(null)}
        />
      </div>
    </OrganizationLayout>
  );
};

export default EventManagement;
